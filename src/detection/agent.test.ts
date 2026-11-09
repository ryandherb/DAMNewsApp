import { describe, expect, it } from "vitest";
import { createDetectionAgent, type AgentErrorEvent, type AgentOptions } from "./agent";
import type { Classifier, ClassifierInput, ClassifierOutput, Result, ClassifierError } from "./classifier";
import { detectionSignalSchema, type DetectionSignal, type TranscriptChunk } from "./contracts";

const chunk = (text: string, startMs: number, isFinal = true): TranscriptChunk => ({
  sessionId: "s1",
  text,
  startMs,
  endMs: startMs + 2000,
  isFinal,
});

const graph: ClassifierOutput = {
  shouldVisualize: true,
  subject: "econ",
  visualType: "graph",
  modeHint: "static",
  confidence: 0.9,
  keywords: ["demand curve"],
};

type Reply = Result<ClassifierOutput, ClassifierError> | ((input: ClassifierInput) => Result<ClassifierOutput, ClassifierError>);

function setup(reply: Reply | (() => Promise<never>), options: Partial<AgentOptions> = {}) {
  const inputs: ClassifierInput[] = [];
  const signals: DetectionSignal[] = [];
  const errors: AgentErrorEvent[] = [];
  const classifier: Classifier = {
    classify: async (input) => {
      inputs.push(input);
      if (typeof reply === "function") return (reply as (i: ClassifierInput) => Result<ClassifierOutput, ClassifierError>)(input);
      return reply;
    },
  };
  const agent = createDetectionAgent({
    classifier,
    onSignal: (s) => signals.push(s),
    onError: (e) => errors.push(e),
    ...options,
  });
  return { agent, inputs, signals, errors };
}

const ok = (value: ClassifierOutput): Result<ClassifierOutput, ClassifierError> => ({ ok: true, value });

describe("createDetectionAgent", () => {
  it("emits a validated signal for an escalating chunk", async () => {
    const { agent, inputs, signals } = setup(ok(graph));
    await agent.push(chunk("the demand curve slopes downward", 0));
    expect(inputs).toHaveLength(1);
    expect(signals).toHaveLength(1);
    const [signal] = signals;
    expect(detectionSignalSchema.safeParse(signal).success).toBe(true);
    expect(signal).toMatchObject({
      id: "sig_1",
      sessionId: "s1",
      windowText: "the demand curve slopes downward",
      subject: "econ",
      visualType: "graph",
      modeHint: "static",
      keywords: ["demand curve"],
      startMs: 0,
      endMs: 2000,
    });
    expect(signal).not.toHaveProperty("followsSignalId");
  });

  it("does not call the classifier for chatter, partial chunks, or invalid chunks", async () => {
    const { agent, inputs, signals, errors } = setup(ok(graph));
    await agent.push(chunk("good morning everyone", 0));
    await agent.push(chunk("the demand curve", 2000, false));
    await agent.push({ ...chunk("x", 0), endMs: -5 });
    expect(inputs).toHaveLength(0);
    expect(signals).toHaveLength(0);
    expect(errors.map((e) => e.stage)).toEqual(["chunk"]);
  });

  it("does not re-classify stale window content when later chatter arrives", async () => {
    const { agent, inputs } = setup(ok(graph));
    await agent.push(chunk("the demand curve slopes downward", 0));
    await agent.push(chunk("any questions so far", 20_000));
    await agent.push(chunk("okay good", 22_000));
    expect(inputs).toHaveLength(1);
  });

  it("applies the confidence threshold (default 0.6, configurable)", async () => {
    const low = ok({ ...graph, confidence: 0.55 });
    const a = setup(low);
    await a.agent.push(chunk("the demand curve slopes downward", 0));
    expect(a.signals).toHaveLength(0);
    const b = setup(low, { config: { confidenceThreshold: 0.5 } });
    await b.agent.push(chunk("the demand curve slopes downward", 0));
    expect(b.signals).toHaveLength(1);
    expect(() => createDetectionAgent({ classifier: a.agent as never, onSignal: () => {}, config: { confidenceThreshold: 2 } })).toThrow(RangeError);
  });

  it("emits nothing when the classifier says no visual", async () => {
    const { agent, signals } = setup(ok({ ...graph, shouldVisualize: false }));
    await agent.push(chunk("the demand curve slopes downward", 0));
    const none = setup(ok({ ...graph, visualType: "none" }));
    await none.agent.push(chunk("the demand curve slopes downward", 0));
    expect(signals).toHaveLength(0);
    expect(none.signals).toHaveLength(0);
  });

  it("respects cooldown (lecture time) and dedupe", async () => {
    const { agent, inputs, signals } = setup(ok(graph));
    await agent.push(chunk("the demand curve slopes downward", 0));
    await agent.push(chunk("the supply curve slopes upward", 4_000)); // inside 8 s cooldown
    expect(inputs).toHaveLength(1);
    await agent.push(chunk("the supply curve slopes upward", 12_000)); // after cooldown
    expect(signals).toHaveLength(2);
  });

  it("filters classifier keywords that are not in the window and falls back to prefilter hits", async () => {
    const { agent, signals } = setup(ok({ ...graph, keywords: ["invented phrase"] }));
    await agent.push(chunk("the demand curve slopes downward", 0));
    expect(signals[0]?.keywords).toEqual(expect.arrayContaining(["demand"]));
    expect(signals[0]?.keywords).not.toContain("invented phrase");
  });

  it("caps keywords at 6", async () => {
    const words = ["demand", "supply", "curve", "shifts", "marginal", "surplus", "shortage"];
    const { agent, signals } = setup(ok({ ...graph, keywords: words }));
    await agent.push(chunk(words.join(" "), 0));
    expect(signals[0]?.keywords).toHaveLength(6);
  });

  describe("dynamic follow-ups", () => {
    const dynamic = (extra: Partial<ClassifierOutput> = {}): ClassifierOutput => ({
      ...graph,
      modeHint: "dynamic",
      keywords: ["shift"],
      ...extra,
    });

    it("bypasses cooldown and follows the previous signal", async () => {
      const replies = [ok(graph), ok(dynamic({ followsSignalId: "sig_1" }))];
      const { agent, signals } = setup(() => replies.shift() as Result<ClassifierOutput, ClassifierError>);
      await agent.push(chunk("here is the demand curve on the graph", 0));
      await agent.push(chunk("now shift it right", 3_000)); // 3 s later: inside cooldown
      expect(signals.map((s) => [s.id, s.modeHint, s.followsSignalId])).toEqual([
        ["sig_1", "static", undefined],
        ["sig_2", "dynamic", "sig_1"],
      ]);
    });

    it("defaults followsSignalId to the last signal when the classifier omits it", async () => {
      const replies = [ok(graph), ok(dynamic())];
      const { agent, signals } = setup(() => replies.shift() as Result<ClassifierOutput, ClassifierError>);
      await agent.push(chunk("here is the demand curve on the graph", 0));
      await agent.push(chunk("now shift it right", 3_000));
      expect(signals[1]?.followsSignalId).toBe("sig_1");
    });

    it("drops a dynamic signal that follows an unknown id or nothing at all", async () => {
      const unknown = setup(ok(dynamic({ followsSignalId: "sig_99" })));
      await unknown.agent.push(chunk("the demand curve shifts", 0));
      expect(unknown.signals).toHaveLength(0);
      expect(unknown.errors[0]?.stage).toBe("signal");
    });

    it("does not spend a classifier call in cooldown without a change cue", async () => {
      const { agent, inputs } = setup(ok(graph));
      await agent.push(chunk("the demand curve slopes downward", 0));
      await agent.push(chunk("the supply curve is steep", 3_000));
      expect(inputs).toHaveLength(1);
    });
  });

  describe("fails closed", () => {
    it("on classifier errors, reporting them without transcript text", async () => {
      const { agent, signals, errors } = setup({ ok: false, error: { kind: "api", message: "API error 500" } });
      await expect(agent.push(chunk("the demand curve slopes downward", 0))).resolves.toBeUndefined();
      expect(signals).toHaveLength(0);
      expect(errors).toEqual([{ stage: "classifier", message: "api: API error 500" }]);
    });

    it("when the classifier throws", async () => {
      const throwing: Classifier = { classify: () => Promise.reject(new Error("boom")) };
      const errors: AgentErrorEvent[] = [];
      const agent = createDetectionAgent({ classifier: throwing, onSignal: () => {}, onError: (e) => errors.push(e) });
      await expect(agent.push(chunk("the demand curve slopes downward", 0))).resolves.toBeUndefined();
      expect(errors[0]).toMatchObject({ stage: "classifier", message: "boom" });
    });

    it("when the classifier hangs past the timeout and ignores the abort signal", async () => {
      const hanging: Classifier = { classify: () => new Promise(() => {}) };
      const errors: AgentErrorEvent[] = [];
      const signals: DetectionSignal[] = [];
      const agent = createDetectionAgent({
        classifier: hanging,
        onSignal: (s) => signals.push(s),
        onError: (e) => errors.push(e),
        config: { classifierTimeoutMs: 20 },
      });
      await agent.push(chunk("the demand curve slopes downward", 0));
      expect(signals).toHaveLength(0);
      expect(errors[0]?.message).toBe("timeout");
    });

    it("on out-of-range classifier output (invalid signal), and when onSignal or onError throw", async () => {
      const bad = setup(ok({ ...graph, confidence: 7 } as ClassifierOutput));
      await bad.agent.push(chunk("the demand curve slopes downward", 0));
      expect(bad.signals).toHaveLength(0);

      const agent = createDetectionAgent({
        classifier: { classify: async () => ok(graph) },
        onSignal: () => {
          throw new Error("consumer bug");
        },
        onError: () => {
          throw new Error("handler bug");
        },
      });
      await expect(agent.push(chunk("the demand curve slopes downward", 0))).resolves.toBeUndefined();
    });
  });

  it("aborts in-flight calls and ignores chunks after close()", async () => {
    let seen: AbortSignal | undefined;
    const slow: Classifier = {
      classify: (_input, signal) => {
        seen = signal;
        return new Promise(() => {});
      },
    };
    const errors: AgentErrorEvent[] = [];
    const agent = createDetectionAgent({ classifier: slow, onSignal: () => {}, onError: (e) => errors.push(e) });
    const pending = agent.push(chunk("the demand curve slopes downward", 0));
    agent.close();
    await pending;
    expect(seen?.aborted).toBe(true);
    expect(errors[0]?.message).toBe("aborted");
    await expect(agent.push(chunk("the supply curve", 30_000))).resolves.toBeUndefined();
  });

  it("coalesces chunks that arrive during a classifier call into one rerun on the newest window", async () => {
    let release: (() => void) | undefined;
    let calls = 0;
    const classifier: Classifier = {
      classify: async (input) => {
        calls += 1;
        if (calls === 1) await new Promise<void>((resolve) => (release = resolve));
        return ok({ ...graph, keywords: [input.latestText.split(" ")[1] ?? "curve"] });
      },
    };
    const signals: DetectionSignal[] = [];
    const agent = createDetectionAgent({ classifier, onSignal: (s) => signals.push(s), config: { cooldownMs: 0, dedupeThreshold: 1 } });
    const first = agent.push(chunk("the demand curve", 0));
    const second = agent.push(chunk("a supply curve", 2_000));
    const third = agent.push(chunk("a surplus curve", 4_000));
    release?.();
    await Promise.all([first, second, third]);
    expect(calls).toBe(2); // in-flight call + one rerun, not three
  });
});
