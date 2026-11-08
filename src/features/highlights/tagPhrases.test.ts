import { describe, expect, it } from "vitest";
import cases from "../../../fixtures/phrases/cases.json";
import { mergeSpans } from "./utils/mergeSpans";
import { tagPhrases } from "./utils/tagPhrases";
import type { PhraseSpan } from "./types";

function quoted(text: string, spans: PhraseSpan[]) {
  return spans.map((s) => ({ kind: s.kind, text: text.slice(s.start, s.end) }));
}

describe("tagPhrases fixtures", () => {
  it.each(cases)("$subject: $text", ({ text, expect: expected }) => {
    expect(quoted(text, tagPhrases(text))).toEqual(expected);
  });
});

describe("tagPhrases interim text", () => {
  it("holds back a span that touches the tail, since it may still grow", () => {
    expect(tagPhrases("F equals m a", { interim: true })).toEqual([]);
  });

  it("marks the span once more words follow it", () => {
    const text = "F equals m a and then";
    expect(quoted(text, tagPhrases(text, { interim: true }))).toEqual([
      { kind: "formula", text: "F equals m" },
    ]);
  });

  it("marks the full span once the text is final", () => {
    const text = "F equals m a";
    expect(quoted(text, tagPhrases(text))).toEqual([{ kind: "formula", text: "F equals m a" }]);
  });
});

describe("tagPhrases invariants", () => {
  it("returns in-bounds, ordered, non-overlapping spans", () => {
    const text = cases.map((c) => c.text).join(". ");
    const spans = tagPhrases(text);
    expect(spans.length).toBeGreaterThan(0);
    let previousEnd = 0;
    for (const span of spans) {
      expect(span.start).toBeGreaterThanOrEqual(previousEnd);
      expect(span.end).toBeGreaterThan(span.start);
      expect(span.end).toBeLessThanOrEqual(text.length);
      previousEnd = span.end;
    }
  });

  it("handles empty and punctuation-only input", () => {
    expect(tagPhrases("")).toEqual([]);
    expect(tagPhrases("...  ?!")).toEqual([]);
  });

  it("stays fast on a long segment", () => {
    const text = Array.from({ length: 50 }, () => cases.map((c) => c.text).slice(0, 5).join(" ")).join(" ");
    expect(text.split(/\s+/).length).toBeGreaterThan(500);
    const timings = Array.from({ length: 5 }, () => {
      const t0 = performance.now();
      tagPhrases(text);
      return performance.now() - t0;
    });
    expect(Math.min(...timings)).toBeLessThan(10);
  });
});

describe("mergeSpans", () => {
  const span = (kind: PhraseSpan["kind"], start: number, end: number): PhraseSpan => ({
    kind,
    start,
    end,
    source: "local",
  });

  it("keeps the longer of two overlapping spans", () => {
    expect(mergeSpans([span("term", 0, 5), span("formula", 3, 12)])).toEqual([span("formula", 3, 12)]);
  });

  it("prefers a formula over a term of equal length", () => {
    expect(mergeSpans([span("term", 0, 5), span("formula", 0, 5)])).toEqual([span("formula", 0, 5)]);
  });

  it("returns survivors in position order", () => {
    expect(mergeSpans([span("term", 10, 14), span("formula", 0, 4)]).map((s) => s.start)).toEqual([0, 10]);
  });
});
