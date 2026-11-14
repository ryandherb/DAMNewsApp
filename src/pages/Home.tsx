import { useEffect, useReducer, useRef, useState } from "react";
import { useSpeechRecognition } from "../features/speech/useSpeechRecognition";
import { TranscriptText } from "../features/highlights/components/HighlightedText";
import { VisualStage } from "../features/visuals/components/VisualStage";
import { emptyVisuals, visualsReducer } from "../features/visuals/visualsState";
import { Icon } from "../components/Icon";
import { useTheme } from "../features/theme/useTheme";
import { DetectionLegend, DetectionSignals, DetectionText, useDetection } from "../detection";
import { useLiveSession } from "../features/live/useLiveSession";
import type { Connection } from "../features/live/liveConnection";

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
    return saved >= MIN_TEXT_SIZE && saved <= MAX_TEXT_SIZE
      ? saved
      : DEFAULT_TEXT_SIZE;
  } catch {
    return DEFAULT_TEXT_SIZE;
  }
}

const CONNECTION_LABELS: Record<Connection, string> = {
  live: "Visuals connected",
  connecting: "Connecting visuals…",
  offline: "Visuals offline",
};

function loadHighlights() {
  try {
    return localStorage.getItem(HIGHLIGHTS_KEY) !== "off";
  } catch {
    return true;
  }
}

export function Home() {
  const [visuals, dispatchVisuals] = useReducer(visualsReducer, emptyVisuals);
  // Transcript goes to the pipeline server; validated visuals come back into the stage.
  const live = useLiveSession(dispatchVisuals);
  const { supported, status, error, segments, interim, start, stop, clear } =
    useSpeechRecognition({ sink: live.sink });
  const [textSize, setTextSize] = useState(loadTextSize);
  const [highlights, setHighlights] = useState(loadHighlights);
  const { theme, toggle: toggleTheme } = useTheme();
  // Detection calls the dev API, so it starts off under tests (no network in unit tests).
  const [detect, setDetect] = useState(import.meta.env.MODE !== "test");
  const detection = useDetection(segments, detect);
  // Display options fold behind one button on narrow screens; always shown on wide ones.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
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
        <header className="topbar">
          <div className="brand">
            <h1>Lecture Transcription</h1>
          </div>
        </header>
        <div className="workspace graph-paper">
          <p role="alert" className="error">
            This browser doesn't support live speech recognition. Please open
            this page in Chrome or Edge.
          </p>
        </div>
      </main>
    );
  }

  const listening = status === "listening";
  const empty = segments.length === 0 && !interim;
  const lastIndex = segments.length - 1;

  return (
    <main className="app">
      <header className="topbar">
        <div className="brand">
          <h1>Lecture Transcription</h1>
          <p role="status" className="status">
            <span
              className={listening ? "dot dot-on" : "dot"}
              aria-hidden="true"
            />
            {listening ? "Listening" : "Stopped"}
          </p>
          <p
            className="status"
            title={
              live.pipeline
                ? `Detection: ${live.pipeline.detection}. Information: ${live.pipeline.information}. Generation: ${live.pipeline.generation}.`
                : undefined
            }
          >
            <span
              className={live.connection === "live" ? "dot dot-on" : "dot"}
              aria-hidden="true"
            />
            {live.problem ?? CONNECTION_LABELS[live.connection]}
          </p>
        </div>

        <div className="toolbar">
          <button
            type="button"
            className="options-toggle"
            aria-expanded={optionsOpen}
            aria-controls="display-options"
            onClick={() => setOptionsOpen((open) => !open)}
          >
            <Icon name="options" />
            Display
          </button>
          <div
            id="display-options"
            className={
              optionsOpen ? "display-options is-open" : "display-options"
            }
          >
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
              <span className="size-value">{textSize}%</span>
              <button
                type="button"
                aria-label="Larger text"
                disabled={textSize >= MAX_TEXT_SIZE}
                onClick={() => setTextSize((s) => s + TEXT_SIZE_STEP)}
              >
                A+
              </button>
            </div>
            <button
              type="button"
              aria-pressed={theme === "dark"}
              onClick={toggleTheme}
            >
              <Icon name="theme" />
              Dark mode
            </button>
            <button
              type="button"
              onClick={() => {
                clear();
                // A cleared transcript starts a fresh detection session.
                live.restart();
              }}
              disabled={empty}
            >
              <Icon name="clear" />
              Clear
            </button>
          </div>
          <button
            type="button"
            className="primary"
            onClick={listening ? stop : start}
          >
            <Icon name={listening ? "stop" : "mic"} />
            {listening ? "Stop listening" : "Start listening"}
          </button>
        </div>
      </header>

      <div className="desk">
        <div className="workspace graph-paper">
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
          <VisualStage state={visuals} dispatch={dispatchVisuals} />
          {detect && (
            <DetectionSignals
              signals={detection.signals}
              classifier={detection.classifier}
            />
          )}
        </div>

        <div className="notebook">
          <div className="notebook-head">
            <h2>Transcript</h2>
            {detect && <DetectionLegend />}
            {highlights && !detect && (
              <p className="legend">
                <mark className="hl hl-term">Term</mark>
                <mark className="hl hl-formula">Formula</mark>
              </p>
            )}
          </div>
          <div
            ref={transcriptRef}
            className="notebook-page"
            style={{ fontSize: `${textSize}%` }}
            aria-label="Transcript"
            role="region"
            tabIndex={0}
            onScroll={handleScroll}
          >
            {empty && (
              <p className="line notebook-placeholder">
                {listening
                  ? "Waiting for speech…"
                  : "Press Start listening, then speak."}
              </p>
            )}
            {/* Only final text is announced; interim words get revised constantly. */}
            <div role="log" aria-live="polite" aria-relevant="additions">
              {segments.map((segment, i) => (
                <p
                  key={segment.id}
                  className={
                    i === lastIndex && !interim ? "line line-now" : "line"
                  }
                >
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
              <p className="line line-now interim" aria-hidden="true">
                {detect ? (
                  <DetectionText text={interim} />
                ) : (
                  <TranscriptText text={interim} enabled={highlights} interim />
                )}
              </p>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
