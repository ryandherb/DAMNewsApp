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
  const whole = [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
  return whole.length > 0 ? whole : edgeOverlap(text, trimmed);
}

const WORD = /[\p{L}\p{N}']+/gu;

/**
 * A keyword can span two transcript segments ("x squared plus y squared equals" + "seven"). When
 * this segment holds only part of it, find that part: the segment's trailing words that start the
 * keyword, its leading words that end the keyword, or the whole segment inside the keyword.
 * Whole words only, compared case-insensitively.
 */
function edgeOverlap(text: string, keyword: string): { start: number; end: number }[] {
  const kw = [...keyword.matchAll(WORD)].map((m) => m[0].toLowerCase());
  const words = [...text.matchAll(WORD)].map((m) => ({ w: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
  if (kw.length < 2 || words.length === 0) return [];
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((w, i) => w === b[i]);
  const span = (from: number, to: number) => [{ start: words[from]?.start ?? 0, end: words[to]?.end ?? 0 }];
  const ws = words.map((x) => x.w);

  // The whole segment sits inside the keyword.
  for (let i = 0; i + ws.length <= kw.length && ws.length < kw.length; i++) {
    if (same(kw.slice(i, i + ws.length), ws)) return span(0, ws.length - 1);
  }
  // Longest run of trailing segment words that begins the keyword, or of leading words that ends it.
  // A single shared word must be at least 4 letters, so "the" or "of" alone never lights up.
  const enough = (part: readonly string[]) => part.length >= 2 || (part[0]?.length ?? 0) >= 4;
  for (let k = Math.min(kw.length - 1, ws.length); k >= 1; k--) {
    const tail = ws.slice(-k);
    if (same(tail, kw.slice(0, k)) && enough(tail)) return span(ws.length - k, ws.length - 1);
    const head = ws.slice(0, k);
    if (same(head, kw.slice(-k)) && enough(head)) return span(0, k - 1);
  }
  return [];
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
