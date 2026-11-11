// Detectors that push each eval case's chunks through the real detection agent on a fake clock.

import { createDetectionAgent } from "../agent";
import type { Classifier } from "../classifier";
import { createLlmClassifier, DEFAULT_LLM_MODEL, promptVersion, type LlmUsageRecord } from "../llmClassifier";
import type { DetectionSignal, TranscriptChunk } from "../contracts";
import { createMockClassifier } from "../mockClassifier";
import { createRulesClassifier } from "../rulesClassifier";
import { createCachingClassifier, defaultCacheDir } from "./cachingClassifier";
import type { ChunkTrace, Detector, DetectorDiagnostics, EvalCase } from "./types";

export const CLASSIFIERS = ["mock", "rules", "live"] as const;
export type EvalClassifier = (typeof CLASSIFIERS)[number];

const CHUNK_STEP_MS = 3_000;
const CHUNK_DURATION_MS = 2_000;
const ORACLE_CONFIDENCE = 0.9;

/**
 * Oracle: answers with the case's own labels whenever the agent asks. It cannot be wrong about a
 * label, so the score is the ceiling of what prefilter gating, cooldown and dedupe allow. A
 * "dynamic" label is only returned once the agent has shown a prior signal to modify.
 */
export function createOracleClassifier(testCase: EvalCase): Classifier {
  return createMockClassifier((input) => ({
    shouldVisualize: testCase.shouldTrigger,
    subject: testCase.expectedSubject,
    visualType: testCase.expectedVisualType,
    modeHint: testCase.expectedMode === "dynamic" && input.recentSignals.length > 0 ? "dynamic" : "static",
    confidence: testCase.shouldTrigger ? ORACLE_CONFIDENCE : 0,
    keywords: [],
  }));
}

export interface AgentDetector {
  detector: Detector;
  /** Agent errors (classifier failures, invalid chunks or signals) seen so far. Messages never hold transcript text. */
  errors(): readonly string[];
  /** Per-call token usage and latency (live classifier only). */
  usage?(): readonly LlmUsageRecord[];
  /** One line to print before the run (e.g. a fallback or "text leaves the machine" notice). */
  notice?: string;
}

/**
 * One fresh agent per case. Chunks are 3 s apart in lecture time, and the wall clock handed to
 * the agent is fake and advances with them, so results never depend on real time. The verdict
 * is the LAST signal emitted, because a dynamic case is labelled by its follow-up; any signal
 * at all counts as "triggered".
 */
export function createAgentDetector(makeClassifier: (testCase: EvalCase) => Classifier): AgentDetector {
  const errors: string[] = [];
  const detector: Detector = async (chunks, testCase) => {
    let now = 0;
    let chunkIndex = 0;
    let classifierCalls = 0;
    const traces: ChunkTrace[] = [];
    const signals: DetectionSignal[] = [];
    const inner = makeClassifier(testCase);
    const counting: Classifier = {
      classify: (input, signal) => {
        classifierCalls += 1;
        return inner.classify(input, signal);
      },
    };
    const agent = createDetectionAgent({
      classifier: counting,
      onTrace: (trace) => traces.push({ ...trace, chunk: chunkIndex }),
      clock: () => now,
      onSignal: (signal) => signals.push(signal),
      onError: (event) => errors.push(`${testCase.id} ${event.stage}: ${event.message}`),
    });
    try {
      for (const [i, text] of chunks.entries()) {
        now = i * CHUNK_STEP_MS;
        chunkIndex = i;
        const chunk: TranscriptChunk = {
          sessionId: testCase.id,
          text,
          startMs: now,
          endMs: now + CHUNK_DURATION_MS,
          isFinal: true,
        };
        await agent.push(chunk);
      }
    } finally {
      agent.close();
    }
    const last = signals.at(-1);
    const diagnostics: DetectorDiagnostics = { traces, classifierCalls };
    return last === undefined
      ? { triggered: false, subject: "other", visualType: "none", modeHint: "static", diagnostics }
      : { triggered: true, subject: last.subject, visualType: last.visualType, modeHint: last.modeHint, diagnostics };
  };
  return { detector, errors: () => errors };
}

export function createEvalDetector(kind: EvalClassifier, env: Readonly<Record<string, string | undefined>> = {}, options: { cache?: boolean; cacheDir?: string } = {}): AgentDetector {
  switch (kind) {
    case "mock":
      return createAgentDetector(createOracleClassifier);
    case "rules": {
      const rules = createRulesClassifier();
      return createAgentDetector(() => rules);
    }
    case "live": {
      if ((env["GEMINI_API_KEY"] ?? "") === "") {
        const rules = createRulesClassifier();
        return {
          ...createAgentDetector(() => rules),
          notice: "NOTICE: --classifier=live needs GEMINI_API_KEY, which is not set. Falling back to the offline rules classifier; no network calls.",
        };
      }
      const model = env["DETECTION_MODEL"] || DEFAULT_LLM_MODEL;
      const records: LlmUsageRecord[] = [];
      const inner = createLlmClassifier({
        model,
        onUsage: (r) => {
          records.push(r);
          console.error(`[llm] call ${records.length}: in=${r.inputTokens} out=${r.outputTokens} ${r.latencyMs}ms`);
        },
      });
      const useCache = options.cache !== false;
      const live = useCache
        ? createCachingClassifier({ inner, promptVersion: promptVersion(), model, dir: options.cacheDir ?? defaultCacheDir() })
        : inner;
      return {
        ...createAgentDetector(() => live),
        usage: () => records,
        notice: `Classifier: live (${model}), cache ${useCache ? "on" : "off"}. Transcript text from uncached eval cases is sent to the Gemini API.`,
      };
    }
    default:
      return assertNever(kind);
  }
}

function assertNever(value: never): never {
  throw new Error(`unreachable: ${String(value)}`);
}
