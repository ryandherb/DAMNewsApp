import { err, ok } from "../result";
import type { TemplateId, TemplatePayloads } from "../templates/schema";
import type { GenerationAgent } from "./types";

// PLACEHOLDER until the real Generation Agent exists. It ignores the transcript and
// returns one fixed example per template, so the whole pipeline (socket → Detection
// → Information → Generation → validation → stage) can run end to end today.
//
// Its output is marked generator: "demo" and the Front End labels it as a
// placeholder, so a student never mistakes it for what the lecturer said.

const DEMO_PAYLOADS: { [K in TemplateId]: TemplatePayloads[K] } = {
  "math.formula": {
    latex: "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}",
    spokenForm: "x equals negative b plus or minus the square root of b squared minus four a c, all over two a",
  },
  "math.graph": {
    xAxis: { label: "x", min: -4, max: 4 },
    yAxis: { label: "y", min: -1, max: 16 },
    curves: [{ label: "y = x²", expression: "x^2" }],
    points: [{ x: 0, y: 0, label: "vertex (0, 0)" }],
  },
  "econ.graph": {
    xAxis: { label: "Quantity", min: 0, max: 10 },
    yAxis: { label: "Price", min: 0, max: 10 },
    curves: [
      { label: "D1", role: "demand", points: [{ x: 1, y: 9 }, { x: 9, y: 1 }] },
      { label: "S", role: "supply", points: [{ x: 1, y: 1 }, { x: 9, y: 9 }] },
    ],
    shifts: [],
    markers: [{ x: 5, y: 5, label: "Equilibrium" }],
  },
  "history.timeline": {
    events: [
      { label: "Assassination of Archduke Franz Ferdinand", dateLabel: "June 1914", sortKey: 1914.5 },
      { label: "Armistice", dateLabel: "November 1918", sortKey: 1918.9 },
    ],
  },
};

export function createDemoGenerationAgent(): GenerationAgent {
  return {
    label: "demo placeholder",
    async generate({ decision }, signal) {
      if (signal.aborted) return err({ kind: "aborted" });
      return ok({ payload: structuredClone(DEMO_PAYLOADS[decision.templateId]), generator: "demo" });
    },
  };
}
