import type { HighlightKind, PhraseSpan } from "../types";

// Lower wins a tie on length.
const KIND_RANK: Record<HighlightKind, number> = { formula: 0, term: 1 };

// Resolves overlaps (longest span wins, formula beats term on a tie) and returns
// the survivors ordered by position.
export function mergeSpans(spans: readonly PhraseSpan[]): PhraseSpan[] {
  const ranked = [...spans].sort(
    (a, b) =>
      b.end - b.start - (a.end - a.start) ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      a.start - b.start,
  );
  const kept: PhraseSpan[] = [];
  for (const span of ranked) {
    if (!kept.some((k) => span.start < k.end && k.start < span.end)) kept.push(span);
  }
  return kept.sort((a, b) => a.start - b.start);
}
