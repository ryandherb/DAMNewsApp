import { describe, expect, it } from "vitest";
import type { InformationContext, InformationDecision } from "../information/types";
import { TemplateIdSchema } from "../templates/schema";
import { createModelGenerationAgent, ModelOutputError, responseSchemaFor, type GenerationModel } from "./modelAgent";

const context: InformationContext = {
  segments: [{ text: "then in 1917 the United States entered the war", startMs: 900000, endMs: 904000 }],
  currentVisuals: [],
  subjectHint: "history",
  nowMs: 904000,
};

const decision: InformationDecision = {
  subject: "history",
  templateId: "history.timeline",
  mode: "dynamic",
  target: { action: "update", visualId: "vis-ww1" },
  title: "World War I",
  confidence: 0.87,
  sourceSpan: { startMs: 900000, endMs: 904000 },
  source: "model",
};

const live = () => new AbortController().signal;

function fakeModel(reply: (call: number) => unknown | Promise<unknown>) {
  const calls: { system: string; user: string; responseSchema: Record<string, unknown> }[] = [];
  const model: GenerationModel = {
    async generate(input) {
      calls.push(input);
      return reply(calls.length);
    },
  };
  return { model, calls };
}

const payload = { events: [{ label: "US enters the war", dateLabel: "1917", sortKey: 1917.3 }] };

describe("createModelGenerationAgent", () => {
  it("returns the model's payload, unvalidated, marked as model output", async () => {
    const { model } = fakeModel(() => ({ status: "ok", payload }));
    const agent = createModelGenerationAgent({ model, label: "fake" });
    expect(await agent.generate({ decision, context }, live())).toEqual({ ok: true, value: { payload, generator: "model" } });
    expect(agent.label).toBe("fake");
  });

  it("puts the transcript, the existing payload on update, and repair issues in the prompt", async () => {
    const { model, calls } = fakeModel(() => ({ status: "ok", payload }));
    const agent = createModelGenerationAgent({ model, label: "fake" });
    const existing = {
      templateId: "history.timeline" as const,
      payload: { events: [{ label: "Armistice-unique-marker", dateLabel: "1918", sortKey: 1918.9 }] },
    };
    await agent.generate({ decision, context, existing, repair: { issues: ["events: duplicate event"] } }, live());
    const user = calls[0]?.user ?? "";
    expect(user).toContain("<transcript>\n<latest>then in 1917 the United States entered the war</latest>\n</transcript>");
    expect(user).toContain("Armistice-unique-marker");
    expect(user).toContain("events: duplicate event");
    expect(calls[0]?.system).toContain("history.timeline");
  });

  it("marks the newest line as <latest> and keeps earlier lines separate", async () => {
    const { model, calls } = fakeModel(() => ({ status: "ok", payload }));
    const agent = createModelGenerationAgent({ model, label: "fake" });
    const twoLines: InformationContext = {
      ...context,
      segments: [
        { text: "the integral of 5x", startMs: 0, endMs: 2000 },
        { text: "5 + 4", startMs: 9000, endMs: 10000 },
      ],
    };
    await agent.generate({ decision, context: twoLines }, live());
    expect(calls[0]?.user).toContain("<transcript>\n<earlier>\nthe integral of 5x\n</earlier>\n<latest>5 + 4</latest>\n</transcript>");
  });

  it("leaves out the existing payload and repair section on a plain create", async () => {
    const { model, calls } = fakeModel(() => ({ status: "ok", payload }));
    const agent = createModelGenerationAgent({ model, label: "fake" });
    await agent.generate({ decision: { ...decision, target: { action: "create" } }, context }, live());
    expect(calls[0]?.user).not.toContain("<existing_payload>");
    expect(calls[0]?.user).not.toContain("<repair>");
  });

  it("maps an explicit insufficient answer to insufficient-content", async () => {
    const { model } = fakeModel(() => ({ status: "insufficient" }));
    const agent = createModelGenerationAgent({ model, label: "fake" });
    expect(await agent.generate({ decision, context }, live())).toEqual({ ok: false, error: { kind: "insufficient-content" } });
  });

  it.each([null, "text", [], { status: "ok" }, { status: "maybe", payload }, { status: "ok", payload: [1, 2] }])(
    "maps a malformed envelope %j to invalid-output",
    async (reply) => {
      const { model } = fakeModel(() => reply);
      const agent = createModelGenerationAgent({ model, label: "fake" });
      expect(await agent.generate({ decision, context }, live())).toEqual({ ok: false, error: { kind: "invalid-output" } });
    },
  );

  it("maps a refused or truncated answer to invalid-output, and other throws to model-unavailable", async () => {
    const refused = createModelGenerationAgent({
      model: { generate: () => Promise.reject(new ModelOutputError("response truncated")) },
      label: "fake",
    });
    expect(await refused.generate({ decision, context }, live())).toEqual({ ok: false, error: { kind: "invalid-output" } });
    const broken = createModelGenerationAgent({ model: { generate: () => Promise.reject(new Error("API error 500")) }, label: "fake" });
    expect(await broken.generate({ decision, context }, live())).toEqual({
      ok: false,
      error: { kind: "model-unavailable", reason: "error" },
    });
  });

  it("times out a slow model", async () => {
    const slow: GenerationModel = {
      generate: (_input, signal) =>
        new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))),
    };
    const agent = createModelGenerationAgent({ model: slow, label: "fake", timeoutMs: 10 });
    expect(await agent.generate({ decision, context }, live())).toEqual({
      ok: false,
      error: { kind: "model-unavailable", reason: "timeout" },
    });
  });

  it("returns aborted when the session ends, before or during the call", async () => {
    const { model, calls } = fakeModel(() => ({ status: "ok", payload }));
    const agent = createModelGenerationAgent({ model, label: "fake" });
    const ended = new AbortController();
    ended.abort();
    expect(await agent.generate({ decision, context }, ended.signal)).toEqual({ ok: false, error: { kind: "aborted" } });
    expect(calls).toHaveLength(0);

    const during = new AbortController();
    const hanging: GenerationModel = {
      generate: (_input, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
          during.abort();
        }),
    };
    const agent2 = createModelGenerationAgent({ model: hanging, label: "fake" });
    expect(await agent2.generate({ decision, context }, during.signal)).toEqual({ ok: false, error: { kind: "aborted" } });
  });
});

describe("responseSchemaFor", () => {
  it.each(TemplateIdSchema.options)("derives a Gemini-compatible reply schema for %s", (templateId) => {
    const schema = responseSchemaFor(templateId);
    const text = JSON.stringify(schema);
    expect(text).not.toContain("$schema");
    expect(text).not.toContain("additionalProperties");
    expect(text).not.toContain('"default"');
    // Bounds make Gemini reject the schema outright (HTTP 400, "too many states for
    // serving"); zod enforces them after the reply instead.
    for (const bound of ["minimum", "maximum", "minItems", "maxItems", "minLength", "maxLength"]) {
      expect(text).not.toContain(`"${bound}"`);
    }
    expect(schema).toMatchObject({ type: "object", required: ["status"], properties: { status: { enum: ["ok", "insufficient"] } } });
    expect(schema.properties).toHaveProperty("payload.type", "object");
  });
});
