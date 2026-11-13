import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Classifier, ClassifierInput, ClassifierOutput } from "../classifier";
import { cacheKey, createCachingClassifier } from "./cachingClassifier";

const input: ClassifierInput = { windowText: "the parabola opens upward", latestText: "the parabola opens upward", reasons: [], recentSignals: [] };
const output: ClassifierOutput = { shouldVisualize: true, subject: "math", visualType: "graph", modeHint: "static", confidence: 0.8, keywords: [] };
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(result: Awaited<ReturnType<Classifier["classify"]>>) {
  const dir = mkdtempSync(join(tmpdir(), "eval-cache-"));
  dirs.push(dir);
  let calls = 0;
  const inner: Classifier = { classify: async () => (calls++, result) };
  const make = (model = "m", promptVersion = "v1") => createCachingClassifier({ inner, promptVersion, model, dir });
  return { make, calls: () => calls };
}

describe("createCachingClassifier", () => {
  it("calls the inner classifier once per key", async () => {
    const s = setup({ ok: true, value: output });
    const c = s.make();
    await c.classify(input, new AbortController().signal);
    const second = await c.classify(input, new AbortController().signal);
    expect(s.calls()).toBe(1);
    expect(second).toEqual({ ok: true, value: output });
  });

  it("misses when model or prompt version changes", async () => {
    const s = setup({ ok: true, value: output });
    await s.make("a").classify(input, new AbortController().signal);
    await s.make("b").classify(input, new AbortController().signal);
    await s.make("a", "v2").classify(input, new AbortController().signal);
    expect(s.calls()).toBe(3);
  });

  it("does not cache errors", async () => {
    const s = setup({ ok: false, error: { kind: "api", message: "boom" } });
    const c = s.make();
    await c.classify(input, new AbortController().signal);
    await c.classify(input, new AbortController().signal);
    expect(s.calls()).toBe(2);
  });

  it("keys differ by window text", () => {
    expect(cacheKey("v", "m", input)).not.toBe(cacheKey("v", "m", { ...input, windowText: "other" }));
  });
});
