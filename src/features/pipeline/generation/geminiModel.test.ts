// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createGeminiGenerationModel, type GenerationUsageRecord } from "./geminiModel";
import { ModelOutputError } from "./modelAgent";

const request = { system: "sys", user: "user text", responseSchema: { type: "object" } };
const live = () => new AbortController().signal;

function reply(body: unknown, status = 200): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
}

const okBody = (text: string, finishReason = "STOP") => ({
  candidates: [{ finishReason, content: { parts: [{ text }] } }],
  usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40 },
});

function fakeFetch(...responses: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next === undefined) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("createGeminiGenerationModel", () => {
  it("sends a deterministic structured-output request with the key in a header", async () => {
    const { fn, calls } = fakeFetch(reply(okBody('{"status":"insufficient"}')));
    const usage: GenerationUsageRecord[] = [];
    const model = createGeminiGenerationModel({ apiKey: "test-key", model: "gemini-x", fetch: fn, onUsage: (u) => usage.push(u) });
    expect(await model.generate(request, live())).toEqual({ status: "insufficient" });

    const call = calls[0];
    expect(call?.url).toContain("/models/gemini-x:generateContent");
    expect(call?.url).not.toContain("test-key");
    expect((call?.init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(String(call?.init.body)) as Record<string, any>;
    expect(body["generationConfig"]).toMatchObject({
      temperature: 0,
      responseMimeType: "application/json",
      responseJsonSchema: { type: "object" },
    });
    expect(body["systemInstruction"]).toEqual({ parts: [{ text: "sys" }] });
    expect(usage).toEqual([expect.objectContaining({ model: "gemini-x", inputTokens: 120, outputTokens: 40 })]);
  });

  it("retries once on a transient status, then succeeds", async () => {
    const { fn, calls } = fakeFetch(reply("busy", 503), reply(okBody('{"status":"ok","payload":{}}')));
    const model = createGeminiGenerationModel({ apiKey: "k", fetch: fn });
    expect(await model.generate(request, live())).toEqual({ status: "ok", payload: {} });
    expect(calls).toHaveLength(2);
  });

  it("throws a plain error on a persistent API error (model-unavailable)", async () => {
    const { fn } = fakeFetch(reply("bad", 400));
    const model = createGeminiGenerationModel({ apiKey: "k", fetch: fn });
    const thrown = await model.generate(request, live()).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(ModelOutputError);
  });

  it.each([
    ["safety block", okBody("{}", "SAFETY")],
    ["prompt blocked", { promptFeedback: { blockReason: "OTHER" } }],
    ["truncated", okBody('{"status":"ok"', "MAX_TOKENS")],
    ["not JSON", okBody("here is your graph: secret transcript words")],
    ["empty", { candidates: [] }],
  ])("throws ModelOutputError with a fixed message when the answer is unusable: %s", async (_name, body) => {
    const { fn } = fakeFetch(reply(body));
    const model = createGeminiGenerationModel({ apiKey: "k", fetch: fn });
    const thrown = await model.generate(request, live()).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(ModelOutputError);
    expect((thrown as Error).message).not.toContain("secret");
  });

  it("refuses to call without a key", async () => {
    const { fn, calls } = fakeFetch();
    const model = createGeminiGenerationModel({ apiKey: "", fetch: fn });
    await expect(model.generate(request, live())).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});
