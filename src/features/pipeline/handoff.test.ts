import { describe, expect, it } from "vitest";
import { createDetectionAgent, createRulesClassifier, detectionSignalSchema, type DetectionSignal } from "../../detection";
import examples from "../../../fixtures/pipeline/handoff-examples.json";
import { createHeuristicInformationAgent } from "./information/heuristicAgent";
import { informationContextFromDetection } from "./information/fromDetection";
import { InformationDecisionSchema, type CurrentVisualSummary } from "./information/types";
import { TemplateIdSchema } from "./templates/schema";
import { validateTemplatePayload } from "./templates/validate";
import { createModelGenerationAgent } from "./generation/modelAgent";

// fixtures/pipeline/handoff-examples.json is the worked example of every stage's
// output (see docs/pipeline-handoff.md). These tests keep it honest: if a
// contract changes, the examples fail here before a teammate copies a stale one.

interface Example {
  name: string;
  detectionSignal: unknown;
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
      const parsed = detectionSignalSchema.safeParse(ex.detectionSignal);

      it("example Detection signal matches Detection's real contract", () => {
        expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
      });

      const ctx = parsed.success
        ? informationContextFromDetection(parsed.data, ex.currentVisuals, ex.nowMs)
        : informationContextFromDetection({ windowText: "", startMs: 0, endMs: 0, subject: "other" }, [], 0);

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

      it("the model Generation Agent carries the example through to the same validated template", async () => {
        // Fake model answering with the example payload: checks the envelope, prompt
        // inputs and hand-off to validation, not the model's accuracy (npm run eval).
        const generation = createModelGenerationAgent({
          label: "fake",
          model: { generate: async () => ({ status: "ok", payload: structuredClone(ex.filledTemplate.payload) }) },
        });
        const decision = InformationDecisionSchema.parse(ex.informationDecision);
        const generated = await generation.generate({ decision, context: ctx }, live());
        expect(generated.ok).toBe(true);
        if (!generated.ok) return;
        const checked = validateTemplatePayload(decision.templateId, generated.value.payload);
        expect(checked.ok && checked.value).toEqual(ex.filledTemplate);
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

  it("uses the caller's separate segments inside the window, falling back to windowText", () => {
    const window = { windowText: "the integral of 5x 5 + 4", startMs: 1000, endMs: 10_000, subject: "math" as const };
    const transcript = [
      { text: "before the window", startMs: 0, endMs: 900 },
      { text: "the integral of 5x", startMs: 1000, endMs: 3000 },
      { text: "5 + 4", startMs: 9000, endMs: 10_000 },
    ];
    expect(informationContextFromDetection(window, [], 10_000, transcript).segments.map((s) => s.text)).toEqual([
      "the integral of 5x",
      "5 + 4",
    ]);
    expect(informationContextFromDetection(window, [], 10_000, []).segments).toEqual([
      { text: "the integral of 5x 5 + 4", startMs: 1000, endMs: 10_000 },
    ]);
  });

  it("drops Detection's \"other\" subject instead of guessing", () => {
    const ctx = informationContextFromDetection({ ...trigger, subject: "other" }, [], 30);
    expect("subjectHint" in ctx).toBe(false);
  });
});

describe("speech → Detection → Information, end to end (offline)", () => {
  // The real Detection Agent with its offline rules classifier, feeding the real
  // offline Information Agent. No network: this is what the hack-day wiring does.
  it("a spoken econ explanation becomes an econ.graph decision", async () => {
    const signals: DetectionSignal[] = [];
    const detection = createDetectionAgent({
      classifier: createRulesClassifier(),
      onSignal: (s) => signals.push(s),
      onError: () => {},
    });
    const lines = [
      "let's look at the market for coffee",
      "if demand increases the demand curve shifts right",
      "and the equilibrium price rises",
    ];
    let t = 0;
    for (const text of lines) {
      await detection.push({ sessionId: "s1", text, startMs: t, endMs: t + 3000, isFinal: true });
      t += 3000;
    }
    detection.close();

    expect(signals.length).toBeGreaterThan(0);
    const signal = signals[0]!;
    const information = createHeuristicInformationAgent();
    const result = await information.classify(
      informationContextFromDetection(signal, [], signal.endMs),
      live(),
    );
    expect(result.ok && result.value.templateId).toBe("econ.graph");
  });
});
