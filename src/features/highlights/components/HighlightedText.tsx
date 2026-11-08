import { memo, useMemo, type ReactNode } from "react";
import { tagPhrases } from "../utils/tagPhrases";
import type { PhraseSpan } from "../types";

export function HighlightedText({ text, spans }: { text: string; spans: readonly PhraseSpan[] }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) parts.push(text.slice(cursor, span.start));
    parts.push(
      <mark key={span.start} className={`hl hl-${span.kind}`} data-kind={span.kind}>
        {text.slice(span.start, span.end)}
      </mark>,
    );
    cursor = span.end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

interface TranscriptTextProps {
  text: string;
  enabled: boolean;
  interim?: boolean;
}

// Spans are derived from the text, never stored, so they can't drift out of sync.
export const TranscriptText = memo(function TranscriptText({
  text,
  enabled,
  interim = false,
}: TranscriptTextProps) {
  const spans = useMemo(
    () => (enabled ? tagPhrases(text, { interim }) : []),
    [text, enabled, interim],
  );
  return <HighlightedText text={text} spans={spans} />;
});
