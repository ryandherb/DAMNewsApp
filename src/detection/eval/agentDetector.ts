// Detectors that push each eval case's chunks through the real detection agent on a fake clock.

import { createDetectionAgent } from "../agent";
import type { Classifier } from "../classifier";
import type { DetectionSignal, TranscriptChunk } from "../contracts";
import { createMockClassifier } from "../mockClassifier";
import { createRulesClassifier } from "../rulesClassifier";
import type { Detector, EvalCase } from "./types";

export const CLASSIFIERS = ["mock", "rules"] as const;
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
    const signals: DetectionSignal[] = [];
    const agent = createDetectionAgent({
      classifier: makeClassifier(testCase),
      clock: () => now,
      onSignal: (signal) => signals.push(signal),
      onError: (event) => errors.push(`${testCase.id} ${event.stage}: ${event.message}`),
    });
    try {
      for (const [i, text] of chunks.entries()) {
        now = i * CHUNK_STEP_MS;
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
    return last === undefined
      ? { triggered: false, subject: "other", visualType: "none", modeHint: "static" }
      : { triggered: true, subject: last.subject, visualType: last.visualType, modeHint: last.modeHint };
  };
  return { detector, errors: () => errors };
}

export function createEvalDetector(kind: EvalClassifier): AgentDetector {
  switch (kind) {
    case "mock":
      return createAgentDetector(createOracleClassifier);
    case "rules": {
      const rules = createRulesClassifier();
      return createAgentDetector(() => rules);
    }
    default:
      return assertNever(kind);
  }
}

function assertNever(value: never): never {
  throw new Error(`unreachable: ${String(value)}`);
}
