import { describe, expect, it } from "vitest";
import { TemplateIdSchema } from "../templates/schema";
import { validateTemplatePayload } from "../templates/validate";
import { createDemoGenerationAgent } from "./demoAgent";

const context = { segments: [], currentVisuals: [], nowMs: 0 };

describe("createDemoGenerationAgent", () => {
  const agent = createDemoGenerationAgent();

  it.each(TemplateIdSchema.options)("returns a valid, labelled placeholder for %s", async (templateId) => {
    const decision = {
      subject: "math" as const,
      templateId,
      mode: "static" as const,
      target: { action: "create" as const },
      title: "t",
      confidence: 0.9,
      sourceSpan: { startMs: 0, endMs: 1 },
      source: "heuristic" as const,
    };
    const result = await agent.generate({ decision, context }, new AbortController().signal);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.generator).toBe("demo");
    const checked = validateTemplatePayload(templateId, result.value.payload);
    expect(checked.ok ? [] : checked.error.issues).toEqual([]);
  });

  it("returns aborted when the session has ended", async () => {
    const controller = new AbortController();
    controller.abort();
    const decision = {
      subject: "math" as const,
      templateId: "math.formula" as const,
      mode: "static" as const,
      target: { action: "create" as const },
      title: "t",
      confidence: 0.9,
      sourceSpan: { startMs: 0, endMs: 1 },
      source: "heuristic" as const,
    };
    expect(await agent.generate({ decision, context }, controller.signal)).toEqual({ ok: false, error: { kind: "aborted" } });
  });
});
