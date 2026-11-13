import { describe, expect, it } from "vitest";
import type { ClassifierInput, ClassifierOutput } from "./classifier";
import { createMockClassifier } from "./mockClassifier";

const input: ClassifierInput = { windowText: "the demand curve", latestText: "the demand curve", reasons: [], recentSignals: [] };
const graph: ClassifierOutput = {
  shouldVisualize: true,
  subject: "econ",
  visualType: "graph",
  modeHint: "static",
  confidence: 0.9,
  keywords: ["demand curve"],
};
const signal = new AbortController().signal;

describe("createMockClassifier", () => {
  it("answers every call with a fixed output and records inputs", async () => {
    const mock = createMockClassifier(graph);
    expect(await mock.classify(input, signal)).toEqual({ ok: true, value: graph });
    expect(await mock.classify(input, signal)).toEqual({ ok: true, value: graph });
    expect(mock.calls).toEqual([input, input]);
  });

  it("passes error results through", async () => {
    const mock = createMockClassifier({ ok: false, error: { kind: "timeout", message: "timeout" } });
    expect(await mock.classify(input, signal)).toEqual({ ok: false, error: { kind: "timeout", message: "timeout" } });
  });

  it("consumes a queue in order, then answers no visual", async () => {
    const mock = createMockClassifier([graph, (i) => ({ ...graph, keywords: [i.latestText] })]);
    expect(await mock.classify(input, signal)).toMatchObject({ ok: true, value: graph });
    expect(await mock.classify(input, signal)).toMatchObject({ ok: true, value: { keywords: ["the demand curve"] } });
    expect(await mock.classify(input, signal)).toMatchObject({ ok: true, value: { shouldVisualize: false, visualType: "none" } });
  });
});
