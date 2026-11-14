import { describe, expect, it, vi } from "vitest";
import type { Classifier, ClassifierError, ClassifierInput, ClassifierOutput, Result } from "./classifier";
import { createFallbackClassifier, isRateLimit } from "./fallbackClassifier";

const input: ClassifierInput = { windowText: "y equals x squared", latestText: "y equals x squared", reasons: ["equals"], recentSignals: [] };

const output = (confidence: number): ClassifierOutput => ({
  shouldVisualize: true,
  subject: "math",
  visualType: "formula",
  modeHint: "static",
  confidence,
  keywords: [],
});

const ok = (confidence: number): Result<ClassifierOutput, ClassifierError> => ({ ok: true, value: output(confidence) });
const err = (kind: ClassifierError["kind"], message: string): Result<ClassifierOutput, ClassifierError> => ({ ok: false, error: { kind, message } });

function fake(...results: Result<ClassifierOutput, ClassifierError>[]): Classifier & { calls: number } {
  const c = {
    calls: 0,
    classify: vi.fn(async () => {
      const r = results[Math.min(c.calls, results.length - 1)];
      c.calls++;
      if (r === undefined) throw new Error("no result configured");
      return r;
    }),
  };
  return c;
}

const live = () => new AbortController().signal;

describe("createFallbackClassifier", () => {
  it("returns the primary's answer when it succeeds", async () => {
    const primary = fake(ok(0.9));
    const fallback = fake(ok(0.5));
    const result = await createFallbackClassifier(primary, fallback).classify(input, live());
    expect(result).toEqual(ok(0.9));
    expect(fallback.calls).toBe(0);
  });

  it("falls back on a non-abort error without blocking the primary", async () => {
    const primary = fake(err("timeout", "timed out"), ok(0.9));
    const fallback = fake(ok(0.5));
    const onFallback = vi.fn();
    const c = createFallbackClassifier(primary, fallback, { onFallback });
    expect(await c.classify(input, live())).toEqual(ok(0.5));
    expect(await c.classify(input, live())).toEqual(ok(0.9));
    expect(onFallback).toHaveBeenCalledWith({ kind: "timeout", message: "timed out" });
  });

  it("skips the primary during the rate-limit cooldown, then tries it again", async () => {
    let t = 0;
    const primary = fake(err("api", "API error 429"), ok(0.9));
    const fallback = fake(ok(0.5));
    const c = createFallbackClassifier(primary, fallback, { rateLimitCooldownMs: 1000, now: () => t });
    expect(await c.classify(input, live())).toEqual(ok(0.5));
    t = 999;
    expect(await c.classify(input, live())).toEqual(ok(0.5));
    expect(primary.calls).toBe(1);
    t = 1000;
    expect(await c.classify(input, live())).toEqual(ok(0.9));
    expect(primary.calls).toBe(2);
  });

  it("does not fall back when the request was aborted", async () => {
    const primary = fake(err("aborted", "request aborted"));
    const fallback = fake(ok(0.5));
    const result = await createFallbackClassifier(primary, fallback).classify(input, live());
    expect(result.ok).toBe(false);
    expect(fallback.calls).toBe(0);
  });

  it("survives a throwing onFallback hook", async () => {
    const c = createFallbackClassifier(fake(err("api", "API error 500")), fake(ok(0.5)), {
      onFallback: () => {
        throw new Error("boom");
      },
    });
    expect(await c.classify(input, live())).toEqual(ok(0.5));
  });
});

describe("isRateLimit", () => {
  it("matches only HTTP 429 api errors", () => {
    expect(isRateLimit({ kind: "api", message: "API error 429" })).toBe(true);
    expect(isRateLimit({ kind: "api", message: "API error 500" })).toBe(false);
    expect(isRateLimit({ kind: "timeout", message: "429" })).toBe(false);
  });
});
