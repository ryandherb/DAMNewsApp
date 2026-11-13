import { describe, expect, it } from "vitest";
import examples from "../../../fixtures/pipeline/handoff-examples.json";
import { createHeuristicInformationAgent } from "./information/heuristicAgent";
import { informationContextFromDetection } from "./information/fromDetection";
import { InformationDecisionSchema, type CurrentVisualSummary } from "./information/types";
import { TemplateIdSchema } from "./templates/schema";
import { validateTemplatePayload } from "./templates/validate";

// fixtures/pipeline/handoff-examples.json is the worked example of every stage's
// output (see docs/pipeline-handoff.md). These tests keep it honest: if a
// contract changes, the examples fail here before a teammate copies a stale one.

interface Example {
  name: string;
  detectionSignal: { windowText: string; startMs: number; endMs: number; subject: string };
  currentVisuals: CurrentVisualSummary[];
  nowMs: number;
  informationDecision: unknown;
  filledTemplate: { templateId: string; payload: unknown };
}

const live = () => new AbortController().signal;

describe("pipeline hand-off examples", () => {
  const agent = createHeuristicInformationAgent();

  for (const ex of examples as Example[]) {
    describe(ex.name, () => {
      const ctx = informationContextFromDetection(ex.detectionSignal, ex.currentVisuals, ex.nowMs);

      it("example Information decision matches the schema", () => {
        expect(InformationDecisionSchema.safeParse(ex.informationDecision).success).toBe(true);
      });

      it("the offline Information Agent agrees on template, mode and target", async () => {
        const expected = InformationDecisionSchema.parse(ex.informationDecision);
        const result = await agent.classify(ctx, live());
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.templateId).toBe(expected.templateId);
        expect(result.value.mode).toBe(expected.mode);
        expect(result.value.target).toEqual(expected.target);
        expect(result.value.sourceSpan).toEqual(expected.sourceSpan);
      });

      it("example Generation output passes both validation layers", () => {
        const templateId = TemplateIdSchema.parse(ex.filledTemplate.templateId);
        const result = validateTemplatePayload(templateId, ex.filledTemplate.payload);
        expect(result.ok ? [] : result.error.issues).toEqual([]);
      });
    });
  }
});

describe("informationContextFromDetection", () => {
  const trigger = { windowText: "supply and demand", startMs: 10, endMs: 20 };

  it("passes a known subject on as the hint", () => {
    const ctx = informationContextFromDetection({ ...trigger, subject: "econ" }, [], 30);
    expect(ctx).toEqual({
      segments: [{ text: "supply and demand", startMs: 10, endMs: 20 }],
      currentVisuals: [],
      subjectHint: "econ",
      nowMs: 30,
    });
  });

  it("drops Detection's \"other\" subject instead of guessing", () => {
    const ctx = informationContextFromDetection({ ...trigger, subject: "other" }, [], 30);
    expect("subjectHint" in ctx).toBe(false);
  });
});
