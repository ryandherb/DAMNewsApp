import { describe, expect, it } from "vitest";
import cases from "../__fixtures__/cases.json";
import { alwaysFalseDetector } from "./placeholderDetector";
import type { Subject, VisualType } from "../contracts";
import { createAgentDetector, createOracleClassifier } from "./agentDetector";
import { evaluate, formatComparison, formatReport, formatTrace, furthestStage } from "./runEval";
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

  it("scores mode accuracy and prints false positives, misses and wrong-category lists with ids", async () => {
    const mk = (id: string, shouldTrigger: boolean, mode: EvalCase["expectedMode"] = "static"): EvalCase => ({
      id,
      chunks: ["x"],
      shouldTrigger,
      expectedSubject: shouldTrigger ? "econ" : "other",
      expectedVisualType: shouldTrigger ? "graph" : "none",
      expectedMode: mode,
      noisyAsr: false,
    });
    const set = [mk("ok", true, "dynamic"), mk("mode-bad", true, "dynamic"), mk("fn", true), mk("fp", false), mk("tn", false)];
    const answers: Record<string, ReturnType<Detector>> = {
      ok: { triggered: true, subject: "econ", visualType: "graph", modeHint: "dynamic" },
      "mode-bad": { triggered: true, subject: "econ", visualType: "graph", modeHint: "static" },
      fn: { triggered: false, subject: "other", visualType: "none", modeHint: "static" },
      fp: { triggered: true, subject: "math", visualType: "formula", modeHint: "static" },
      tn: { triggered: false, subject: "other", visualType: "none", modeHint: "static" },
    };
    const report = await evaluate((_chunks, c) => answers[c.id] as ReturnType<Detector>, set);
    expect(report.modeAccuracy).toBeCloseTo(1 / 2);
    const text = formatReport(report);
    expect(text).toContain("Mode accuracy: 50.0%");
    expect(text).toMatch(/False positives[^\n]*\(1\):\n {2}fp /);
    expect(text).toMatch(/Misses[^\n]*\(1\):\n {2}fn /);
    expect(text).toMatch(/Wrong category[^\n]*\(1\):\n {2}mode-bad .*expected=econ\/graph\/dynamic predicted=econ\/graph\/static/);
  });
});

describe("trace diagnostics", () => {
  const mk = (id: string, chunks: string[], shouldTrigger: boolean): EvalCase => ({
    id,
    chunks,
    shouldTrigger,
    expectedSubject: shouldTrigger ? "econ" : "other",
    expectedVisualType: shouldTrigger ? "graph" : "none",
    expectedMode: "static",
    noisyAsr: false,
  });

  it("picks the furthest stage, later chunks winning ties", () => {
    const t = (chunk: number, stage: "no-escalate" | "below-threshold" | "emitted") => ({ chunk, stage, windowText: "", matchedRules: [] });
    expect(furthestStage([])).toBeUndefined();
    expect(furthestStage([t(0, "below-threshold"), t(1, "no-escalate")])).toMatchObject({ stage: "below-threshold", chunk: 0 });
    expect(furthestStage([t(0, "emitted"), t(1, "emitted")])).toMatchObject({ chunk: 1 });
  });

  it("tallies stages for misses and false positives, per-type recall, and classifier calls", async () => {
    const cases = [
      mk("hit", ["here is the demand curve with price on the vertical axis"], true),
      mk("silent", ["good morning everyone"], true), // missed: prefilter never escalates
      mk("fp", ["here is the demand curve with price on the vertical axis"], false), // oracle says no
    ];
    const { detector } = createAgentDetector((c) => createOracleClassifier(c.id === "fp" ? { ...c, shouldTrigger: true, expectedSubject: "econ", expectedVisualType: "graph" } : c));
    const report = await evaluate(detector, cases);
    expect(report.stageCounts.falseNegatives["no-escalate"]).toBe(1);
    expect(report.stageCounts.falsePositives.emitted).toBe(1);
    expect(report.recallByType.graph).toEqual({ triggered: 1, total: 2, recall: 0.5 });
    expect(report.recallByType.formula.recall).toBeNull();
    expect(report.classifierCalls).toEqual({ total: 2, perCase: 2 / 3, max: 1 });
    const text = formatReport(report);
    expect(text).toContain("furthest=no-escalate");
    expect(text).toContain("furthest=emitted");
    expect(text).toContain("calls=1");
    expect(formatComparison([{ name: "cases", report }, { name: "holdout", report }])).toMatch(/graph recall\s+50\.0% \(1\/2\)\s+50\.0% \(1\/2\)/);
  });

  it("formats a full single-case trace", async () => {
    const c = mk("t1", ["good morning", "here is the demand curve with price on the vertical axis"], true);
    const { detector } = createAgentDetector(createOracleClassifier);
    const verdict = await detector(c.chunks, c);
    const text = formatTrace(c, verdict.diagnostics?.traces ?? [], verdict.diagnostics?.classifierCalls ?? 0);
    expect(text).toContain("chunk 0:");
    expect(text).toContain("stage:   no-escalate");
    expect(text).toContain("stage:   emitted");
    expect(text).toContain("classifier calls: 1");
  });

  it("omits diagnostics for detectors that do not report them", async () => {
    const report = await evaluate(alwaysFalseDetector, [mk("x", ["a"], true)]);
    expect(report.classifierCalls).toBeNull();
    expect(report.misses[0]?.furthest).toBeUndefined();
  });
});

describe("formatSweep", () => {
  it("computes precision and recall per threshold from recorded confidences", async () => {
    const { formatSweep } = await import("./runEval");
    const base = { total: 0 } as never;
    const report = {
      ...(base as object),
      candidates: [
        { shouldTrigger: true, confidence: 0.95 },
        { shouldTrigger: true, confidence: 0.55 },
        { shouldTrigger: false, confidence: 0.65 },
        { shouldTrigger: false, confidence: null },
      ],
    } as never;
    const out = formatSweep([{ name: "cases", report }], [0.5, 0.7]);
    expect(out).toMatch(/cases\s+0\.5\s+66\.7%\s+100\.0%\s+2\s+1\s+0/);
    expect(out).toMatch(/cases\s+0\.7\s+100\.0%\s+50\.0%\s+1\s+0\s+1/);
  });
});
