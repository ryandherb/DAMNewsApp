// Deterministic in-memory Classifier for tests. Records every input it receives and answers with
// a fixed reply, a queue of replies, or a function of the input. No network, no timers.

import type { Classifier, ClassifierError, ClassifierInput, ClassifierOutput, Result } from "./classifier";

export type MockReply =
  | ClassifierOutput
  | Result<ClassifierOutput, ClassifierError>
  | ((input: ClassifierInput) => ClassifierOutput | Result<ClassifierOutput, ClassifierError>);

export interface MockClassifier extends Classifier {
  /** Every input passed to classify(), in call order. */
  readonly calls: readonly ClassifierInput[];
}

const NO_VISUAL: ClassifierOutput = {
  shouldVisualize: false,
  subject: "other",
  visualType: "none",
  modeHint: "static",
  confidence: 0,
  keywords: [],
};

function toResult(value: ClassifierOutput | Result<ClassifierOutput, ClassifierError>): Result<ClassifierOutput, ClassifierError> {
  return "ok" in value ? value : { ok: true, value };
}

/**
 * A single reply is returned for every call. An array is consumed in order; once it is exhausted,
 * every further call answers "no visual".
 */
export function createMockClassifier(reply: MockReply | readonly MockReply[]): MockClassifier {
  const calls: ClassifierInput[] = [];
  const queue = Array.isArray(reply) ? [...(reply as readonly MockReply[])] : null;
  return {
    calls,
    classify: async (input) => {
      calls.push(input);
      const next = queue === null ? (reply as MockReply) : (queue.shift() ?? NO_VISUAL);
      return toResult(typeof next === "function" ? next(input) : next);
    },
  };
}
