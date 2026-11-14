import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyResults,
  emptyTranscript,
  finishSession,
  type RecognizedResult,
} from "../transcript/transcript";
import type { TranscriptSink } from "./transcriptSink";

export type Status = "listening" | "stopped";

const RESTART_DELAY_MS = 250;
const QUICK_END_MS = 1000;
const MAX_QUICK_ENDS = 5;

const IGNORED_ERRORS = new Set(["no-speech", "aborted"]);

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed":
    "Microphone access was denied. Allow the microphone in your browser settings, then press Start again.",
  "service-not-allowed":
    "Speech recognition is blocked in this browser. Check your browser settings, then press Start again.",
  "audio-capture":
    "No microphone was found. Connect a microphone, then press Start again.",
  network:
    "Speech recognition needs an internet connection. Check your connection, then press Start again.",
};
const GENERIC_ERROR = "Speech recognition stopped unexpectedly. Press Start to try again.";

function getRecognitionConstructor() {
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

export interface SpeechRecognitionOptions {
  /** Receives each finalized segment. Omit to keep the transcript local only. */
  sink?: TranscriptSink;
}

export function useSpeechRecognition({ sink }: SpeechRecognitionOptions = {}) {
  const [supported] = useState(() => Boolean(getRecognitionConstructor()));
  const [status, setStatus] = useState<Status>("stopped");
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState(emptyTranscript);

  const wantListening = useRef(false);
  const recognition = useRef<SpeechRecognition | null>(null);
  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const session = useRef(0);
  const quickEnds = useRef(0);
  const sinkRef = useRef(sink);
  // id -> text last handed to the sink, so each segment is sent once and
  // re-sent only if the browser revises it.
  const sentSegments = useRef(new Map<string, string>());

  useEffect(() => {
    sinkRef.current = sink;
  }, [sink]);

  // Sending is a side effect, so it happens here rather than inside the
  // setTranscript updaters (which must stay pure; StrictMode runs them twice).
  useEffect(() => {
    const target = sinkRef.current;
    if (!target) return;
    for (const segment of transcript.segments) {
      if (sentSegments.current.get(segment.id) === segment.text) continue;
      sentSegments.current.set(segment.id, segment.text);
      try {
        target.sendSegment(segment);
      } catch (err) {
        console.error("Transcript sink failed to accept a segment", err);
      }
    }
  }, [transcript.segments]);

  const fail = useCallback((message: string) => {
    wantListening.current = false;
    setError(message);
    setStatus("stopped");
  }, []);

  const begin = useCallback(() => {
    const Recognition = getRecognitionConstructor();
    if (!Recognition) return;

    const rec = new Recognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";

    const thisSession = ++session.current;
    const startedAt = Date.now();
    let heardSpeech = false;

    rec.onresult = (event) => {
      heardSpeech = true;
      const results: RecognizedResult[] = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        results.push({ index: i, text: result[0].transcript, isFinal: result.isFinal });
      }
      const now = Date.now();
      setTranscript((t) => applyResults(t, thisSession, results, now));
    };

    rec.onerror = (event) => {
      if (IGNORED_ERRORS.has(event.error)) return;
      fail(ERROR_MESSAGES[event.error] ?? GENERIC_ERROR);
    };

    // Chrome ends sessions on its own after silence or a time limit, so keep
    // going until the user stops. Rapid empty sessions mean it isn't working,
    // and saying "Listening" through that would be misleading.
    rec.onend = () => {
      const now = Date.now();
      recognition.current = null;
      setTranscript((t) => finishSession(t, thisSession, now));
      if (!wantListening.current) return;

      const endedQuickly = !heardSpeech && now - startedAt < QUICK_END_MS;
      quickEnds.current = endedQuickly ? quickEnds.current + 1 : 0;
      if (quickEnds.current >= MAX_QUICK_ENDS) {
        fail(GENERIC_ERROR);
        return;
      }
      restartTimer.current = setTimeout(() => {
        restartTimer.current = null;
        if (wantListening.current) begin();
      }, RESTART_DELAY_MS);
    };

    recognition.current = rec;
    try {
      rec.start();
    } catch {
      recognition.current = null;
      fail(GENERIC_ERROR);
    }
  }, [fail]);

  const start = useCallback(() => {
    wantListening.current = true;
    quickEnds.current = 0;
    setError(null);
    setStatus("listening");
    // A session still winding down from stop() restarts itself in onend.
    if (!recognition.current && !restartTimer.current) begin();
  }, [begin]);

  const stop = useCallback(() => {
    wantListening.current = false;
    if (restartTimer.current) {
      clearTimeout(restartTimer.current);
      restartTimer.current = null;
    }
    // stop(), not abort(), so words already spoken still get finalized.
    recognition.current?.stop();
    setStatus("stopped");
  }, []);

  // Clearing only affects the local view; segments already sent stay sent.
  const clear = useCallback(() => {
    sentSegments.current.clear();
    setTranscript(emptyTranscript);
  }, []);

  useEffect(
    () => () => {
      wantListening.current = false;
      if (restartTimer.current) {
        clearTimeout(restartTimer.current);
        restartTimer.current = null;
      }
      if (recognition.current) {
        recognition.current.onresult = null;
        recognition.current.onerror = null;
        recognition.current.onend = null;
        recognition.current.abort();
        recognition.current = null;
      }
    },
    [],
  );

  return {
    supported,
    status,
    error,
    segments: transcript.segments,
    interim: transcript.interim,
    start,
    stop,
    clear,
  };
}
