// Pure text rendering helpers for the detection demo. No I/O; env is read only for NO_COLOR.

export interface Span {
  start: number;
  end: number;
}

export interface HighlightOptions {
  color: boolean;
}

const BOLD_UNDERLINE = "\u001b[1;4m";
const RESET = "\u001b[0m";

/** Sort spans and merge any that overlap or touch. Invalid/empty spans are dropped. */
export function mergeSpans(spans: readonly Span[], length: number): Span[] {
  const clamped = spans
    .map((s) => ({ start: Math.max(0, s.start), end: Math.min(length, s.end) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Span[] = [];
  for (const span of clamped) {
    const last = merged[merged.length - 1];
    if (last !== undefined && span.start <= last.end) {
      last.end = Math.max(last.end, span.end);
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

export function highlight(
  text: string,
  matches: readonly Span[],
  { color }: HighlightOptions,
): string {
  if (!color || process.env["NO_COLOR"] !== undefined) return text;
  let out = "";
  let cursor = 0;
  for (const { start, end } of mergeSpans(matches, text.length)) {
    out += text.slice(cursor, start) + BOLD_UNDERLINE + text.slice(start, end) + RESET;
    cursor = end;
  }
  return out + text.slice(cursor);
}

/**
 * A line of spaces and carets (^) that sits directly beneath `text`, with a caret under every
 * character of every merged span. Tabs in the text are mirrored as tabs so columns still line up.
 * Offsets are UTF-16 code units, like the matches themselves. Trailing spaces are omitted.
 */
export function caretLine(text: string, matches: readonly Span[]): string {
  const marked = new Array<boolean>(text.length).fill(false);
  for (const { start, end } of mergeSpans(matches, text.length)) marked.fill(true, start, end);
  let out = "";
  for (let i = 0; i < text.length; i++) out += marked[i] ? "^" : text[i] === "\t" ? "\t" : " ";
  return out.trimEnd();
}

export type ColorMode = "auto" | "always" | "never";

/**
 * Decide whether to emit ANSI color. NO_COLOR always wins (even over "always"), matching what
 * `highlight` does, so the caller can rely on this answer to decide whether to fall back to marks.
 */
export function resolveColor(
  mode: ColorMode,
  isTTY: boolean,
  env: Readonly<Record<string, string | undefined>>,
): boolean {
  if (env["NO_COLOR"] !== undefined || mode === "never") return false;
  return mode === "always" || isTTY;
}
