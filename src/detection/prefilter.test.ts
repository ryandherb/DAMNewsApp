import { describe, expect, it } from "vitest";
import cases from "./__fixtures__/cases.json";
import { shouldEscalate } from "./prefilter";
import { evalCasesSchema } from "./eval/types";

const fixtures = evalCasesSchema.parse(cases);
const positives = fixtures.filter((c) => c.shouldTrigger);
const negatives = fixtures.filter((c) => !c.shouldTrigger);
const textOf = (chunks: readonly string[]) => chunks.join(" ");

describe("shouldEscalate", () => {
  it("is pure and deterministic", () => {
    const text = "the derivative of x squared";
    expect(shouldEscalate(text)).toEqual(shouldEscalate(text));
  });

  it("does not escalate empty text", () => {
    expect(shouldEscalate("")).toEqual({ escalate: false, reasons: [], matches: [] });
  });

  it("explains why it escalated", () => {
    const { escalate, reasons } = shouldEscalate("the demand curve shifts in 1999");
    expect(escalate).toBe(true);
    expect(reasons).toEqual(expect.arrayContaining(["econ-vocabulary", "graph-vocabulary", "year"]));
  });

  it("returns match spans as offsets into the window text", () => {
    const text = "so the derivative of x squared is 2x";
    const { matches } = shouldEscalate(text);
    expect(matches.length).toBeGreaterThan(0);
    for (const m of matches) {
      expect(m.start).toBeGreaterThanOrEqual(0);
      expect(m.end).toBeLessThanOrEqual(text.length);
      expect(m.end).toBeGreaterThan(m.start);
    }
    expect(matches).toContainEqual({ rule: "math-vocabulary", start: 7, end: 17 });
    expect(matches).toContainEqual({ rule: "operator-words", start: 23, end: 30 });
  });

  it("reports every occurrence of a rule, not just the first", () => {
    const spans = shouldEscalate("plus this and minus that").matches.filter(
      (m) => m.rule === "operator-words",
    );
    expect(spans).toHaveLength(2);
  });

  it.each([
    ["relative-time timeline", "dinosaurs died out sixty six million years ago", "timeline-vocabulary"],
    ["years later", "about two hundred years later the glaciers retreated", "timeline-vocabulary"],
    ["spoken exponent", "two to the n grows faster than any polynomial", "operator-words"],
    ["rate formula", "the growth rate is output this year over output last year", "operator-words"],
    ["named concept", "next up is the Maclaurin series", "math-concept"],
    ["definition cue", "the variance is defined as the mean squared deviation", "definition-cue"],
    ["formula-for cue", "here's the formula for compound interest", "definition-cue"],
  ])("escalates a %s", (_name, text, reason) => {
    const result = shouldEscalate(text);
    expect(result.escalate).toBe(true);
    expect(result.reasons).toContain(reason);
  });

  describe("positives (recall)", () => {
    it.each(positives.map((c) => [c.id, c] as const))("escalates %s", (_id, c) => {
      expect(shouldEscalate(textOf(c.chunks)).escalate).toBe(true);
    });
  });

  describe("negatives (filtering)", () => {
    it("filters out a majority of negatives", () => {
      const filtered = negatives.filter((c) => !shouldEscalate(textOf(c.chunks)).escalate);
      expect(filtered.length / negatives.length).toBeGreaterThanOrEqual(0.5);
    });
  });
});
