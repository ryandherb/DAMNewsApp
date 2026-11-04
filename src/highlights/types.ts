// Prototype-only span model. Move to shared/ as a zod schema with the rest of the
// protocol; offsets are character positions within a single segment's text.
export type HighlightKind = "formula" | "term";

export interface PhraseSpan {
  kind: HighlightKind;
  start: number;
  end: number;
  source: "local" | "llm";
}
