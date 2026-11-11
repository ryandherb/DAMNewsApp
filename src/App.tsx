import { useEffect, useReducer, useRef, useState } from "react";
import { useSpeechRecognition } from "./useSpeechRecognition";
import { TranscriptText } from "./highlights/HighlightedText";
import { VisualStage } from "./visuals/VisualStage";
import { emptyVisuals, visualsReducer } from "./visuals/visualsState";
import { DetectionLegend, DetectionSignals, DetectionText, useDetection } from "./detection";

const HIGHLIGHTS_KEY = "transcript-highlights";
const TEXT_SIZE_KEY = "transcript-text-size";
const DEFAULT_TEXT_SIZE = 200;
const MIN_TEXT_SIZE = 100;
const MAX_TEXT_SIZE = 400;
const TEXT_SIZE_STEP = 25;
const BOTTOM_THRESHOLD_PX = 40;

function loadTextSize() {
  try {
    const saved = Number(localStorage.getItem(TEXT_SIZE_KEY));
    return saved >= MIN_TEXT_SIZE && saved <= MAX_TEXT_SIZE ? saved : DEFAULT_TEXT_SIZE;
  } catch {
    return DEFAULT_TEXT_SIZE;
  }
}

function loadHighlights() {
  try {
    return localStorage.getItem(HIGHLIGHTS_KEY) !== "off";
  } catch {
    return true;
  }
}

export function App() {
  const { supported, status, error, segments, interim, start, stop, clear } =
    useSpeechRecognition();
  const [visuals, dispatchVisuals] = useReducer(visualsReducer, emptyVisuals);
  const [textSize, setTextSize] = useState(loadTextSize);
  const [highlights, setHighlights] = useState(loadHighlights);
  // Local demo wiring: on in `npm run dev`, off under Vitest so the existing highlight tests still apply.
  const [detect, setDetect] = useState(import.meta.env.MODE !== "test");
  const detection = useDetection(segments, detect);
  const transcriptRef = useRef<HTMLElement>(null);
  const followLatest = useRef(true);

  useEffect(() => {
    try {
      localStorage.setItem(TEXT_SIZE_KEY, String(textSize));
    } catch {
      // Private browsing can block storage; the size just won't persist.
    }
  }, [textSize]);

  useEffect(() => {
    try {
      localStorage.setItem(HIGHLIGHTS_KEY, highlights ? "on" : "off");
    } catch {
      // Same as text size: the choice just won't persist.
    }
  }, [highlights]);

  useEffect(() => {
    const el = transcriptRef.current;
    if (el && followLatest.current) el.scrollTop = el.scrollHeight;
  }, [segments, interim, textSize]);

  function handleScroll() {
    const el = transcriptRef.current;
    if (!el) return;
    followLatest.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD_PX;
  }

  if (!supported) {
    return (
      <main className="app">
        <h1>Lecture Transcription</h1>
        <p role="alert" className="error">
          This browser doesn't support live speech recognition. Please open this
          page in Chrome or Edge.
        </p>
      </main>
    );
  }

  const listening = status === "listening";
  const empty = segments.length === 0 && !interim;

  return (
    <main className="app">
      <h1>Lecture Transcription</h1>

      <div className="controls">
        <button
          type="button"
          className="primary"
          onClick={listening ? stop : start}
        >
          {listening ? "Stop listening" : "Start listening"}
        </button>
        <button type="button" onClick={clear} disabled={empty}>
          Clear
        </button>
        <p role="status" className="status">
          <span className={listening ? "dot dot-on" : "dot"} aria-hidden="true" />
          {listening ? "Listening" : "Stopped"}
        </p>
        <button
          type="button"
          aria-pressed={highlights}
          onClick={() => setHighlights((on) => !on)}
        >
          Highlight key phrases
        </button>
        <button
          type="button"
          aria-pressed={detect}
          onClick={() => setDetect((on) => !on)}
        >
          Detect visuals
        </button>
        <div className="text-size" role="group" aria-label="Text size">
          <button
            type="button"
            aria-label="Smaller text"
            disabled={textSize <= MIN_TEXT_SIZE}
            onClick={() => setTextSize((s) => s - TEXT_SIZE_STEP)}
          >
            A−
          </button>
          <span>{textSize}%</span>
          <button
            type="button"
            aria-label="Larger text"
            disabled={textSize >= MAX_TEXT_SIZE}
            onClick={() => setTextSize((s) => s + TEXT_SIZE_STEP)}
          >
            A+
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {detection.error && (
        <p role="alert" className="error">
          {detection.error}
        </p>
      )}

      {detect && <DetectionLegend />}

      {highlights && !detect && (
        <p className="legend">
          Key phrases: <mark className="hl hl-term">Term</mark>{" "}
          <mark className="hl hl-formula">Formula</mark>
        </p>
      )}

      <div className="workspace">
        <VisualStage state={visuals} dispatch={dispatchVisuals} />

        <section
          ref={transcriptRef}
          className="transcript"
          style={{ fontSize: `${textSize}%` }}
          aria-label="Transcript"
          tabIndex={0}
          onScroll={handleScroll}
        >
          {empty && (
            <p className="placeholder">
              {listening ? "Waiting for speech…" : "Press Start listening, then speak."}
            </p>
          )}
          {/* Only final text is announced; interim words get revised constantly. */}
          <div role="log" aria-live="polite" aria-relevant="additions">
            {segments.map((segment) => (
              <p key={segment.id}>
                {detect ? (
                  <DetectionText
                    text={segment.text}
                    keywords={detection.keywordsBySegment.get(segment.id)}
                  />
                ) : (
                  <TranscriptText text={segment.text} enabled={highlights} />
                )}
              </p>
            ))}
          </div>
          {interim && (
            <p className="interim" aria-hidden="true">
              {detect ? (
                <DetectionText text={interim} />
              ) : (
                <TranscriptText text={interim} enabled={highlights} interim />
              )}
            </p>
          )}
        </section>
      </div>

      {detect && <DetectionSignals signals={detection.signals} classifier={detection.classifier} />}
    </main>
  );
}
