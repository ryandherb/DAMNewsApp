import { describe, expect, it } from "vitest";
import type { Classifier } from "../classifier";
import { createAgentDetector, createEvalDetector, createOracleClassifier } from "./agentDetector";
import type { EvalCase } from "./types";

const base: EvalCase = {
  id: "t",
  chunks: ["here is the demand curve with price on the vertical axis"],
  shouldTrigger: true,
  expectedSubject: "econ",
  expectedVisualType: "graph",
  expectedMode: "static",
  noisyAsr: false,
};

describe("agent detector", () => {
  it("runs the case through the agent and reports the signal's labels", async () => {
    const { detector, errors } = createAgentDetector(createOracleClassifier);
    expect(await detector(base.chunks, base)).toEqual({ triggered: true, subject: "econ", visualType: "graph", modeHint: "static" });
    expect(errors()).toEqual([]);
  });

  it("reports no trigger when the prefilter never escalates", async () => {
    const quiet: EvalCase = { ...base, chunks: ["good morning everyone"], shouldTrigger: false, expectedSubject: "other", expectedVisualType: "none" };
    const { detector } = createAgentDetector(createOracleClassifier);
    expect((await detector(quiet.chunks, quiet)).triggered).toBe(false);
  });

  it("uses the last signal, so a dynamic follow-up is judged on its own labels", async () => {
    const dynamic: EvalCase = {
      ...base,
      chunks: ["here is the demand curve, price on the vertical axis", "now shift it right"],
      expectedMode: "dynamic",
    };
    const { detector } = createAgentDetector(createOracleClassifier);
    expect(await detector(dynamic.chunks, dynamic)).toMatchObject({ triggered: true, modeHint: "dynamic" });
  });

  it("collects agent errors without transcript text, and fails closed", async () => {
    const failing: Classifier = { classify: async () => ({ ok: false, error: { kind: "api", message: "boom" } }) };
    const { detector, errors } = createAgentDetector(() => failing);
    expect((await detector(base.chunks, base)).triggered).toBe(false);
    expect(errors()).toEqual(["t classifier: api: boom"]);
  });

  it("builds both named detectors", async () => {
    for (const kind of ["mock", "rules"] as const) {
      const { detector } = createEvalDetector(kind);
      expect((await detector(base.chunks, base)).triggered).toBe(true);
    }
  });
});
