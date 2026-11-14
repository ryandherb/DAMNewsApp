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
    "Microphone access was denied. Allow the microphone in your browser settings, then choose Try again.",
  "service-not-allowed":
    "Speech recognition is blocked in this browser. Check your browser settings, then choose Try again.",
  "audio-capture":
    "No microphone was found. Connect a microphone, then choose Try again.",
  network:
    "Speech recognition needs an internet connection. Check your connection, then choose Try again.",
};
const GENERIC_ERROR = "Speech recognition stopped unexpectedly. Choose Try again to restart it.";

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

  // Clear keeps the old transcript until undone or replaced, so a mis-tap an
  // hour into a lecture can be taken back. Clearing only affects the local
  // view; segments already sent stay sent.
  const latest = useRef(transcript);
  useEffect(() => {
    latest.current = transcript;
  }, [transcript]);
  const cleared = useRef<typeof transcript | null>(null);
  const [canUndoClear, setCanUndoClear] = useState(false);

  const clear = useCallback(() => {
    cleared.current = latest.current;
    sentSegments.current.clear();
    setTranscript(emptyTranscript);
    setCanUndoClear(true);
  }, []);

  const undoClear = useCallback(() => {
    const previous = cleared.current;
    cleared.current = null;
    setCanUndoClear(false);
    if (!previous) return;
    // Restored lines were already sent before the clear; don't send them again.
    for (const segment of previous.segments) sentSegments.current.set(segment.id, segment.text);
    // Keep anything heard since the clear, after the restored lines.
    setTranscript((t) => {
      const restored = new Set(previous.segments.map((s) => s.id));
      return {
        ...t,
        segments: [...previous.segments, ...t.segments.filter((s) => !restored.has(s.id))],
      };
    });
  }, []);

  const dismissUndoClear = useCallback(() => {
    cleared.current = null;
    setCanUndoClear(false);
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
    canUndoClear,
    undoClear,
    dismissUndoClear,
  };
}
