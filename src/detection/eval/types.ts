import { z } from "zod";
import type { AgentTrace } from "../agent";
import { modeHintSchema, subjectSchema, visualTypeSchema, type ModeHint, type Subject, type VisualType } from "../contracts";

export const evalCaseSchema = z
  .object({
    id: z.string().min(1),
    chunks: z.array(z.string()).min(1),
    shouldTrigger: z.boolean(),
    expectedSubject: subjectSchema,
    expectedVisualType: visualTypeSchema,
    expectedMode: modeHintSchema,
    noisyAsr: z.boolean(),
    /** Label is a best guess; excluded from subject/visualType accuracy and the confusion matrix. */
    ambiguous: z.boolean().optional(),
    ambiguityNote: z.string().min(1).optional(),
  })
  .refine((c) => !c.ambiguous || c.ambiguityNote !== undefined, {
    message: "ambiguous cases need an ambiguityNote",
    path: ["ambiguityNote"],
  });
export type EvalCase = z.infer<typeof evalCaseSchema>;

export const evalCasesSchema = z.array(evalCaseSchema);

/** One agent trace tagged with the index of the pushed chunk that produced it. */
export interface ChunkTrace extends AgentTrace {
  chunk: number;
}

/** Optional diagnostics from detectors that run the real agent. Scoring never reads them. */
export interface DetectorDiagnostics {
  traces: readonly ChunkTrace[];
  classifierCalls: number;
}

export interface DetectorVerdict {
  triggered: boolean;
  diagnostics?: DetectorDiagnostics;
  subject: Subject;
  visualType: VisualType;
  modeHint: ModeHint;
}

/**
 * Receives the case's transcript chunks in order and decides whether to trigger. The case itself
 * is passed too so oracle detectors can read its labels; real detectors must ignore it.
 */
export type Detector = (chunks: readonly string[], testCase: EvalCase) => DetectorVerdict | Promise<DetectorVerdict>;
