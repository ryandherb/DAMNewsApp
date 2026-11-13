import { afterEach, describe, expect, it, vi } from "vitest";
import { caretLine, highlight, mergeSpans, resolveColor } from "./render";

// eslint-disable-next-line no-control-regex
const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");

afterEach(() => vi.unstubAllEnvs());

describe("highlight", () => {
  const text = "the derivative of x squared";

  it("keeps the text unchanged once ANSI codes are stripped", () => {
    vi.stubEnv("NO_COLOR", undefined);
    const out = highlight(text, [{ start: 4, end: 14 }, { start: 20, end: 27 }], { color: true });
    expect(out).not.toBe(text);
    expect(out).toContain("\u001b[1;4m");
    expect(stripAnsi(out)).toBe(text);
  });

  it("returns text unchanged when color is false", () => {
    expect(highlight(text, [{ start: 4, end: 14 }], { color: false })).toBe(text);
  });

  it("returns text unchanged when NO_COLOR is set", () => {
    vi.stubEnv("NO_COLOR", "1");
    expect(highlight(text, [{ start: 4, end: 14 }], { color: true })).toBe(text);
  });

  it("wraps merged overlapping spans in a single ANSI run", () => {
    vi.stubEnv("NO_COLOR", undefined);
    const out = highlight("abcdefgh", [{ start: 1, end: 4 }, { start: 3, end: 6 }], { color: true });
    expect(out).toBe("a\u001b[1;4mbcdef\u001b[0mgh");
  });

  it("ignores out-of-range and empty spans", () => {
    expect(highlight("abc", [{ start: 2, end: 2 }, { start: 5, end: 9 }], { color: true })).toBe("abc");
  });
});

describe("mergeSpans", () => {
  it("merges overlapping and touching spans, leaves disjoint ones", () => {
    expect(
      mergeSpans(
        [{ start: 10, end: 12 }, { start: 0, end: 3 }, { start: 2, end: 5 }, { start: 5, end: 6 }],
        20,
      ),
    ).toEqual([{ start: 0, end: 6 }, { start: 10, end: 12 }]);
  });

  it("merges a span fully contained in another", () => {
    expect(mergeSpans([{ start: 0, end: 10 }, { start: 2, end: 4 }], 10)).toEqual([{ start: 0, end: 10 }]);
  });
});

describe("caretLine", () => {
  it("puts carets exactly beneath each matched span", () => {
    //          0         1
    //          0123456789012345
    const text = "the slope is two";
    expect(caretLine(text, [{ start: 4, end: 9 }, { start: 13, end: 16 }])).toBe(
      "    ^^^^^    ^^^",
    );
  });

  it("merges overlapping and touching spans into one run", () => {
    const text = "abcdefghij";
    expect(caretLine(text, [{ start: 1, end: 4 }, { start: 3, end: 6 }, { start: 6, end: 7 }])).toBe(
      " ^^^^^^",
    );
  });

  it("handles a span contained in another and spans clamped to the text", () => {
    expect(caretLine("abcdef", [{ start: 0, end: 4 }, { start: 1, end: 2 }, { start: 4, end: 99 }])).toBe(
      "^^^^^^",
    );
  });

  it("is empty with no matches, and mirrors tabs so columns align", () => {
    expect(caretLine("abc", [])).toBe("");
    expect(caretLine("a\tbc", [{ start: 2, end: 3 }])).toBe(" \t^");
  });

  it("is as long as the text through the last caret", () => {
    const text = "x squared";
    const line = caretLine(text, [{ start: 0, end: 9 }]);
    expect(line).toHaveLength(text.length);
  });
});

describe("resolveColor", () => {
  it("auto follows the TTY", () => {
    expect(resolveColor("auto", true, {})).toBe(true);
    expect(resolveColor("auto", false, {})).toBe(false);
  });
  it("always and never override the TTY", () => {
    expect(resolveColor("always", false, {})).toBe(true);
    expect(resolveColor("never", true, {})).toBe(false);
  });
  it("NO_COLOR wins in every mode", () => {
    for (const mode of ["auto", "always", "never"] as const) {
      expect(resolveColor(mode, true, { NO_COLOR: "1" })).toBe(false);
    }
  });
});
