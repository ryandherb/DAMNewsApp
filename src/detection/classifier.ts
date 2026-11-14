// Contract between the detection agent and whatever decides "is there a visual here?"
// (a rules heuristic or an LLM). Classifier output is untrusted: the agent re-validates it.

import { z } from "zod";
import { modeHintSchema, subjectSchema, visualTypeSchema, type Subject, type VisualType } from "./contracts";

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

/** A signal the agent already emitted, offered to the classifier so it can say what a follow-up modifies. */
export interface SignalRef {
  id: string;
  subject: Subject;
  visualType: VisualType;
}

export interface ClassifierInput {
  /** Rolling window of finalized sentences (untrusted transcript text). */
  windowText: string;
  /** The newest finalized chunk (a substring of windowText). */
  latestText: string;
  /** Prefilter rule names that fired on the window. */
  reasons: readonly string[];
  /** Recently emitted signals, oldest first; the last one is what "it" most likely refers to. */
  recentSignals: readonly SignalRef[];
}

export const classifierOutputSchema = z.object({
  shouldVisualize: z.boolean(),
  subject: subjectSchema,
  visualType: visualTypeSchema,
  modeHint: modeHintSchema,
  confidence: z.number().finite().min(0).max(1),
  // Verbatim phrases to highlight. Bounded loosely here so one over-long phrase can't sink the
  // whole answer; the agent drops any over 100 characters or not found in the window, and falls
  // back to prefilter matches when none survive.
  keywords: z.array(z.string().max(500)).max(20).default([]),
  followsSignalId: z.string().min(1).max(128).nullish(),
});
export type ClassifierOutput = z.infer<typeof classifierOutputSchema>;

export type ClassifierErrorKind = "timeout" | "aborted" | "api" | "refusal" | "invalid-output" | "unexpected";

/** Never carries transcript text. */
export interface ClassifierError {
  kind: ClassifierErrorKind;
  message: string;
}

export interface Classifier {
  classify(input: ClassifierInput, signal: AbortSignal): Promise<Result<ClassifierOutput, ClassifierError>>;
}
