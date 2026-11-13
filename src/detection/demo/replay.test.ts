import { describe, expect, it } from "vitest";
import type { DetectionSignal } from "../contracts";
import { delayBefore, formatSignalJson, formatSignalLine, formatTimestamp, parseTranscript, renderChunk, toTranscriptChunks } from "./replay";

describe("parseTranscript", () => {
  it("parses optional mm:ss prefixes and skips blank lines", () => {
    expect(parseTranscript("00:05 hello\n\n1:30 world\nno stamp\r\n")).toEqual([
      { seconds: 5, text: "hello" },
      { seconds: 90, text: "world" },
      { seconds: null, text: "no stamp" },
    ]);
  });
});

describe("formatTimestamp", () => {
  it("pads and handles missing", () => {
    expect(formatTimestamp(65)).toBe("01:05");
    expect(formatTimestamp(null)).toBe("--:--");
  });
});

const plain = { color: false, marks: false };

const signal: DetectionSignal = {
  id: "sig_4",
  sessionId: "demo",
  windowText: "the demand curve shifts",
  confidence: 0.91,
  subject: "econ",
  visualType: "graph",
  modeHint: "dynamic",
  keywords: ["shifts", "demand curve"],
  followsSignalId: "sig_3",
  startMs: 0,
  endMs: 2000,
};

describe("signal output", () => {
  it("formats the SIGNAL line exactly", () => {
    expect(formatSignalLine(signal)).toBe('▶ SIGNAL econ/graph/dynamic 0.91 follows=sig_3 keywords: ["shifts", "demand curve"]');
  });

  it("omits follows= for static signals", () => {
    const { followsSignalId: _f, ...rest } = signal;
    expect(formatSignalLine({ ...rest, modeHint: "static", confidence: 0.9 })).toBe(
      '▶ SIGNAL econ/graph/static 0.90 keywords: ["shifts", "demand curve"]',
    );
  });

  it("indents the full JSON beneath, and it round-trips", () => {
    const text = formatSignalJson(signal);
    expect(text.split("\n").every((l) => l.startsWith("  "))).toBe(true);
    expect(JSON.parse(text)).toEqual(signal);
  });
});

describe("toTranscriptChunks", () => {
  it("uses timestamps when present and steps 3 s otherwise", () => {
    const chunks = toTranscriptChunks(
      [{ seconds: 10, text: "a" }, { seconds: null, text: "b" }, { seconds: 30, text: "c" }],
      "demo",
    );
    expect(chunks.map((c) => [c.startMs, c.endMs, c.isFinal, c.sessionId])).toEqual([
      [10_000, 12_000, true, "demo"],
      [13_000, 15_000, true, "demo"],
      [30_000, 32_000, true, "demo"],
    ]);
  });
});

describe("renderChunk", () => {
  it("aligns the caret line beneath the text, past the timestamp prefix", () => {
    const text = "the slope is two";
    const lines = renderChunk({ seconds: 3, text }, { color: false, marks: true });
    const [chunkLine, markLine] = lines;
    expect(chunkLine).toBe("[00:03] the slope is two");
    // "slope" starts at column 4 of the text, so column 4 + prefix width on the caret line.
    expect(markLine).toBe(" ".repeat("[00:03] ".length) + "    ^^^^^");
    expect(markLine?.indexOf("^")).toBe(chunkLine?.indexOf("slope"));
  });

  it("marks overlapping matches as one run and puts ESCALATE last", () => {
    const lines = renderChunk({ seconds: 0, text: "x squared" }, { color: false, marks: true });
    expect(lines[1]).toBe("        ^^^^^^^^^");
    expect(lines.at(-1)).toMatch(/ESCALATE/);
  });

  it("can leave out the per-chunk ESCALATE line", () => {
    const lines = renderChunk({ seconds: 0, text: "the slope" }, { color: false, marks: false, escalate: false });
    expect(lines).toEqual(["[00:00] the slope"]);
  });

  it("omits the caret line when marks are off or nothing matched", () => {
    expect(renderChunk({ seconds: 0, text: "the slope" }, plain)).toHaveLength(2);
    expect(renderChunk({ seconds: 0, text: "hello there" }, { color: false, marks: true })).toHaveLength(1);
  });

  it("prints an ESCALATE line with rules for a visual cue", () => {
    const lines = renderChunk({ seconds: 3, text: "the derivative of x squared" }, plain);
    expect(lines[0]).toBe("[00:03] the derivative of x squared");
    expect(lines[1]).toMatch(/^ {2}↳ ESCALATE \[rules: .*math-vocabulary.*\]$/);
  });

  it("prints only the chunk for ordinary chatter", () => {
    expect(renderChunk({ seconds: 0, text: "good morning everyone" }, plain)).toEqual([
      "[00:00] good morning everyone",
    ]);
  });
});

describe("delayBefore", () => {
  const chunks = [
    { seconds: 0, text: "a" },
    { seconds: 10, text: "b" },
    { seconds: null, text: "c" },
  ];
  it("scales by speed and is zero at speed 0", () => {
    expect(delayBefore(chunks, 1, 1)).toBe(10_000);
    expect(delayBefore(chunks, 1, 10)).toBe(1_000);
    expect(delayBefore(chunks, 1, 0)).toBe(0);
    expect(delayBefore(chunks, 0, 1)).toBe(0);
  });
  it("uses a default gap without timestamps", () => {
    expect(delayBefore(chunks, 2, 1)).toBe(3_000);
  });
});
