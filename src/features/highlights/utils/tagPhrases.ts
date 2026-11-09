import { tagFormulas } from "./formulaTagger";
import { mergeSpans } from "./mergeSpans";
import { tagTerms } from "./termTagger";
import type { PhraseSpan } from "../types";

interface TagOptions {
  /**
   * Interim text is revised constantly. A span touching its tail may still be
   * growing ("F equals m" → "F equals m a"), so it is held back until more words
   * arrive or the text is finalized.
   */
  interim?: boolean;
}

// Tier 0: instant, local, subject-agnostic. Pure and synchronous so it can run
// during render.
export function tagPhrases(text: string, { interim = false }: TagOptions = {}): PhraseSpan[] {
  const spans = mergeSpans([...tagFormulas(text), ...tagTerms(text)]);
  if (!interim) return spans;
  const tail = text.trimEnd().length;
  return spans.filter((span) => span.end < tail);
}
