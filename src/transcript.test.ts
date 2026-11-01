import { describe, expect, it } from "vitest";
import { applyResults, emptyTranscript, finishSession } from "./transcript";

describe("applyResults", () => {
  it("holds in-progress words as interim text", () => {
    const t = applyResults(
      emptyTranscript,
      1,
      [{ index: 0, text: " the integral", isFinal: false }],
      100,
    );
    expect(t.segments).toEqual([]);
    expect(t.interim).toBe("the integral");
    expect(t.interimStartedAt).toBe(100);
  });

  it("timestamps a segment from when its words first appeared", () => {
    let t = applyResults(emptyTranscript, 1, [{ index: 0, text: "the", isFinal: false }], 100);
    t = applyResults(t, 1, [{ index: 0, text: " the integral ", isFinal: true }], 500);
    expect(t.segments).toEqual([{ id: "1-0", text: "the integral", startedAt: 100 }]);
    expect(t.interim).toBe("");
    expect(t.interimStartedAt).toBeNull();
  });

  it("handles final and interim results in the same event", () => {
    const t = applyResults(
      emptyTranscript,
      1,
      [
        { index: 0, text: "first", isFinal: true },
        { index: 1, text: "second", isFinal: false },
      ],
      100,
    );
    expect(t.segments.map((s) => s.text)).toEqual(["first"]);
    expect(t.interim).toBe("second");
  });

  it("drops results that are only whitespace", () => {
    const t = applyResults(emptyTranscript, 1, [{ index: 0, text: "  ", isFinal: true }], 100);
    expect(t.segments).toEqual([]);
  });

  it("replaces rather than duplicates a redelivered result", () => {
    let t = applyResults(emptyTranscript, 1, [{ index: 0, text: "draft", isFinal: true }], 100);
    t = applyResults(t, 1, [{ index: 0, text: "corrected", isFinal: true }], 200);
    expect(t.segments).toEqual([{ id: "1-0", text: "corrected", startedAt: 100 }]);
  });

  it("keeps results from different sessions separate", () => {
    let t = applyResults(emptyTranscript, 1, [{ index: 0, text: "one", isFinal: true }], 100);
    t = applyResults(t, 2, [{ index: 0, text: "two", isFinal: true }], 200);
    expect(t.segments.map((s) => s.text)).toEqual(["one", "two"]);
  });
});

describe("finishSession", () => {
  it("keeps unfinalized words as a segment", () => {
    let t = applyResults(emptyTranscript, 1, [{ index: 0, text: "cut off", isFinal: false }], 100);
    t = finishSession(t, 1, 500);
    expect(t.segments).toEqual([{ id: "1-end", text: "cut off", startedAt: 100 }]);
    expect(t.interim).toBe("");
  });

  it("changes nothing when there is no interim text", () => {
    expect(finishSession(emptyTranscript, 1, 100)).toBe(emptyTranscript);
  });
});
