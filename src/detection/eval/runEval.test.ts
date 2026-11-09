import { describe, expect, it } from "vitest";
import cases from "../__fixtures__/cases.json";
import { alwaysFalseDetector } from "./placeholderDetector";
import type { Subject, VisualType } from "../contracts";
import { evaluate, formatReport } from "./runEval";
import { evalCasesSchema, type Detector, type EvalCase } from "./types";

const fixtures = evalCasesSchema.parse(cases);

describe("fixtures", () => {
  it("are valid, unique, and cover the required mix", () => {
    expect(new Set(fixtures.map((c) => c.id)).size).toBe(fixtures.length);
    expect(fixtures.filter((c) => !c.shouldTrigger).length).toBeGreaterThanOrEqual(12);
    expect(fixtures.some((c) => c.noisyAsr && c.shouldTrigger)).toBe(true);
    for (const c of fixtures) expect(c.shouldTrigger).toBe(c.expectedVisualType !== "none");
  });

  it("covers every subject among positives, and dynamic follow-ups", () => {
    const positives = fixtures.filter((c) => c.shouldTrigger);
    for (const subject of ["math", "econ", "history"] as const) {
      expect(positives.some((c) => c.expectedSubject === subject)).toBe(true);
    }
    expect(fixtures.filter((c) => c.expectedMode === "dynamic").length).toBeGreaterThanOrEqual(3);
    // A dynamic case needs the earlier visual in its own window.
    for (const c of fixtures.filter((c) => c.expectedMode === "dynamic")) {
      expect(c.chunks.length).toBeGreaterThan(1);
    }
  });

  it("keeps negatives as other/none/static", () => {
    for (const c of fixtures.filter((c) => !c.shouldTrigger)) {
      expect([c.expectedSubject, c.expectedVisualType, c.expectedMode]).toEqual(["other", "none", "static"]);
    }
  });
});

describe("evaluate", () => {
  it("placeholder: zero recall, undefined precision, every positive is a miss", async () => {
    const report = await evaluate(alwaysFalseDetector, fixtures);
    const positives = fixtures.filter((c) => c.shouldTrigger).length;
    expect(report.recall).toBe(0);
    expect(report.precision).toBeNull();
    expect(report.misses).toHaveLength(positives);
    expect(report.misses.every((m) => m.kind === "false-negative")).toBe(true);
  });

  it("computes metrics, confusion, and misses on a small set", async () => {
    const mk = (
      id: string,
      shouldTrigger: boolean,
      expectedSubject: EvalCase["expectedSubject"],
      expectedVisualType: EvalCase["expectedVisualType"],
      extra: Partial<EvalCase> = {},
    ): EvalCase => ({
      id,
      chunks: ["x"],
      shouldTrigger,
      expectedSubject,
      expectedVisualType,
      expectedMode: "static",
      noisyAsr: false,
      ...extra,
    });
    const small: EvalCase[] = [
      mk("a", true, "econ", "graph"),
      mk("b", true, "math", "formula"),
      mk("c", true, "history", "timeline"),
      mk("d", false, "other", "none"),
      mk("e", false, "other", "none"),
      mk("f", true, "econ", "formula"),
      mk("g", true, "math", "graph", { ambiguous: true, ambiguityNote: "physics?" }),
    ];
    const v = (subject: Subject, visualType: VisualType, triggered = true): ReturnType<Detector> => ({
      triggered,
      subject,
      visualType,
      modeHint: "static",
    });
    const answers: Record<string, ReturnType<Detector>> = {
      a: v("econ", "graph"),
      b: v("math", "graph"), // wrong visualType, right subject
      c: v("other", "none", false), // missed
      d: v("math", "formula"), // false positive
      e: v("other", "none", false),
      f: v("math", "formula"), // right visualType, wrong subject
      g: v("other", "formula"), // ambiguous: excluded from category metrics
    };
    const order = small.map((c) => c.id);
    let calls = 0;
    const detector: Detector = () => answers[order[calls++] ?? "e"] as ReturnType<Detector>;
    const report = await evaluate(detector, small);

    // Detection level counts every case, ambiguous included: TP = a,b,f,g; FP = d; FN = c.
    expect(report.truePositives).toBe(4);
    expect(report.precision).toBeCloseTo(4 / 5);
    expect(report.recall).toBeCloseTo(4 / 5);
    // Category metrics: scored = a, b, f (g excluded).
    expect(report.ambiguousExcluded).toBe(1);
    expect(report.subjectAccuracy).toBeCloseTo(2 / 3);
    expect(report.visualTypeAccuracy).toBeCloseTo(2 / 3);
    expect(report.categoryConfusion).toEqual({
      "econ/graph": { "econ/graph": 1 },
      "math/formula": { "math/graph": 1 },
      "econ/formula": { "math/formula": 1 },
    });
    // The all-cases visualType view still shows the FP and FN.
    expect(report.visualTypeConfusion.none.formula).toBe(1);
    expect(report.visualTypeConfusion.timeline.none).toBe(1);
    expect(report.misses.map((m) => `${m.id}:${m.kind}`)).toEqual([
      "b:wrong-type",
      "c:false-negative",
      "d:false-positive",
      "f:wrong-subject",
    ]);
  });

  it("formats a report with the category matrix", async () => {
    const report = await evaluate(alwaysFalseDetector, fixtures);
    const text = formatReport(report);
    expect(text).toContain("Subject accuracy: n/a");
    expect(text).toContain("(no scored true positives)");
  });
});
