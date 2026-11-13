import { describe, expect, it, vi } from "vitest";
import { createHeuristicInformationAgent } from "./heuristicAgent";
import { createModelInformationAgent, type InformationModel, type ModelOutput } from "./modelAgent";
import { buildSystemPrompt, buildUserMessage } from "./prompt.v1";
import type { InformationContext } from "./types";

const ctx: InformationContext = {
  segments: [{ text: "if income rises demand shifts right", startMs: 0, endMs: 2000 }],
  currentVisuals: [
    { id: "v1", templateId: "econ.graph", mode: "dynamic", title: "Coffee market", updatedAtMs: 1000 },
  ],
  subjectHint: "econ",
  nowMs: 3000,
};

const good: ModelOutput = {
  templateId: "econ.graph",
  mode: "dynamic",
  action: "update",
  updateVisualId: "v1",
  title: "Coffee market",
  confidence: 0.9,
};

/** Deterministic fake: returns queued answers in order; a function entry runs instead. */
function fakeModel(...answers: (unknown | ((signal: AbortSignal) => Promise<unknown>))[]) {
  const calls: { repairNote?: string }[] = [];
  const model: InformationModel = {
    async classify(input, signal) {
      calls.push({ ...(input.repairNote ? { repairNote: input.repairNote } : {}) });
      const next = answers.shift();
      return typeof next === "function" ? (next as (s: AbortSignal) => Promise<unknown>)(signal) : next;
    },
  };
  return { model, calls };
}

const live = () => new AbortController().signal;

describe("model-backed Information Agent", () => {
  it("returns a decision built from valid model output", async () => {
    const { model } = fakeModel(good);
    const result = await createModelInformationAgent({ model }).classify(ctx, live());
    expect(result).toEqual({
      ok: true,
      value: {
        subject: "econ",
        templateId: "econ.graph",
        mode: "dynamic",
        target: { action: "update", visualId: "v1" },
        title: "Coffee market",
        confidence: 0.9,
        sourceSpan: { startMs: 0, endMs: 2000 },
        source: "model",
      },
    });
  });

  it("returns no-template when the model says none", async () => {
    const { model } = fakeModel({ ...good, templateId: "none" });
    const result = await createModelInformationAgent({ model }).classify(ctx, live());
    expect(result).toEqual({ ok: false, error: { kind: "no-template" } });
  });

  it("drops low-confidence answers instead of guessing", async () => {
    const { model } = fakeModel({ ...good, confidence: 0.3 });
    const result = await createModelInformationAgent({ model }).classify(ctx, live());
    expect(result).toEqual({ ok: false, error: { kind: "low-confidence", confidence: 0.3 } });
  });

  it("repairs once after invalid output, then succeeds", async () => {
    const { model, calls } = fakeModel({ ...good, mode: "dynamic", templateId: "math.formula" }, good);
    const result = await createModelInformationAgent({ model }).classify(ctx, live());
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.repairNote).toMatch(/not allowed for math.formula/);
  });

  it("drops output that is still invalid after one repair", async () => {
    const hostile = { templateId: "<script>", mode: "static" };
    const { model, calls } = fakeModel(hostile, hostile, good);
    const result = await createModelInformationAgent({ model }).classify(ctx, live());
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.kind).toBe("invalid-output");
    expect(calls).toHaveLength(2);
  });

  it.each([
    ["an id that is not on screen", { ...good, updateVisualId: "made-up" }],
    ["a visual of another template", { ...good, templateId: "history.timeline" as const }],
    ["out-of-range confidence", { ...good, confidence: 7 }],
    ["an empty title", { ...good, title: "  " }],
    ["non-JSON", "here is my answer: econ"],
    ["null (refusal)", null],
  ])("rejects %s", async (_label, bad) => {
    const { model } = fakeModel(bad, bad);
    const result = await createModelInformationAgent({ model }).classify(ctx, live());
    expect(!result.ok && result.error.kind).toBe("invalid-output");
  });

  it("falls back to the heuristic agent on timeout", async () => {
    const hang = (signal: AbortSignal) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    const { model } = fakeModel(hang);
    const agent = createModelInformationAgent({
      model,
      timeoutMs: 20,
      fallback: createHeuristicInformationAgent(),
    });
    const result = await agent.classify(ctx, live());
    expect(result.ok && result.value.source).toBe("heuristic");
    expect(result.ok && result.value.templateId).toBe("econ.graph");
  });

  it("reports model-unavailable on error without a fallback", async () => {
    const { model } = fakeModel(() => Promise.reject(new Error("503")));
    const result = await createModelInformationAgent({ model }).classify(ctx, live());
    expect(result).toEqual({ ok: false, error: { kind: "model-unavailable", reason: "error" } });
  });

  it("does not fall back when the session aborts mid-call", async () => {
    const controller = new AbortController();
    const fallback = { classify: vi.fn() };
    const { model } = fakeModel(
      (signal: AbortSignal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
          controller.abort();
        }),
    );
    const result = await createModelInformationAgent({ model, fallback }).classify(ctx, controller.signal);
    expect(result).toEqual({ ok: false, error: { kind: "aborted" } });
    expect(fallback.classify).not.toHaveBeenCalled();
  });
});

describe("Information Agent prompt", () => {
  it("lists every template and fences the transcript as data", () => {
    const system = buildSystemPrompt();
    for (const id of ["math.formula", "math.graph", "econ.graph", "history.timeline"]) {
      expect(system).toContain(id);
    }
    const user = buildUserMessage(ctx);
    expect(user).toContain("<transcript>\nif income rises demand shifts right\n</transcript>");
    expect(user).toContain("id: v1 | template: econ.graph");
  });
});
