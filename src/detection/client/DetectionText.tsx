import { memo, useMemo, type ReactNode } from "react";
import type { DetectionSignal } from "../contracts";
import { shouldEscalate } from "../prefilter";
import "./detection.css";

type MarkKind = "pre" | "kw";

interface Run {
  kind: MarkKind | null;
  start: number;
  end: number;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Case-insensitive, whole-word occurrences of `word` in `text`. */
function occurrences(text: string, word: string): { start: number; end: number }[] {
  const trimmed = word.trim();
  if (trimmed === "") return [];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`, "giu");
  return [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

/**
 * Splits `text` into runs: prefilter matches ("pre") and classifier keywords ("kw"); keywords win
 * where both apply. Pure, so it is safe to memoize and to call on interim text.
 */
export function detectionRuns(text: string, keywords: readonly string[]): Run[] {
  const kinds = new Array<MarkKind | null>(text.length).fill(null);
  for (const m of shouldEscalate(text).matches) kinds.fill("pre", Math.max(0, m.start), Math.min(text.length, m.end));
  for (const word of new Set(keywords)) {
    for (const o of occurrences(text, word)) kinds.fill("kw", o.start, o.end);
  }
  const runs: Run[] = [];
  kinds.forEach((kind, i) => {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === kind) last.end = i + 1;
    else runs.push({ kind, start: i, end: i + 1 });
  });
  return runs;
}

const NO_KEYWORDS: readonly string[] = [];

const TITLES: Record<MarkKind, string> = {
  pre: "Prefilter match",
  kw: "Classifier keyword",
};

interface DetectionTextProps {
  text: string;
  keywords?: readonly string[];
}

/** Transcript text with prefilter matches underlined and classifier keywords emphasized. */
export const DetectionText = memo(function DetectionText({ text, keywords = NO_KEYWORDS }: DetectionTextProps) {
  const runs = useMemo(() => detectionRuns(text, keywords), [text, keywords]);
  const parts: ReactNode[] = runs.map((run) => {
    const segment = text.slice(run.start, run.end);
    if (run.kind === null) return segment;
    return (
      <mark key={run.start} className={`det det-${run.kind}`} data-kind={run.kind} title={TITLES[run.kind]}>
        {segment}
      </mark>
    );
  });
  return <>{parts}</>;
});

export function DetectionLegend() {
  return (
    <p className="det-legend">
      Detection: <mark className="det det-pre">prefilter match</mark>{" "}
      <mark className="det det-kw">classifier keyword</mark>
    </p>
  );
}

const formatSeconds = (ms: number) => `${(ms / 1000).toFixed(0)}s`;

export function DetectionSignals({ signals, classifier }: { signals: readonly DetectionSignal[]; classifier: string | null }) {
  return (
    <section className="det-signals" aria-labelledby="det-signals-heading">
      <h2 id="det-signals-heading">
        Detected visuals <span className="det-classifier">({classifier ?? "connecting…"})</span>
      </h2>
      {signals.length === 0 ? (
        <p className="det-empty">No visuals detected yet.</p>
      ) : (
        <ol>
          {signals.map((s) => (
            <li key={s.id} className="det-card">
              <h3>
                {s.visualType} · {s.subject} · {s.modeHint}
              </h3>
              <p className="det-meta">
                confidence {s.confidence.toFixed(2)} · {formatSeconds(s.startMs)}–{formatSeconds(s.endMs)}
                {s.followsSignalId ? ` · follows ${s.followsSignalId}` : ""}
              </p>
              <p>
                {s.keywords.map((k) => (
                  <mark key={k} className="det det-kw">
                    {k}
                  </mark>
                ))}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
