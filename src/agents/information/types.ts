import { z } from "zod";
import type { Result } from "../result";
import { ModeSchema, SubjectSchema, TemplateIdSchema } from "../../templates/schema";

// Information Agent contract. Upstream: the Detection Agent decides *when* a visual
// is needed and hands over this context. Downstream: the Generation Agent receives
// the decision plus the same context and fills the chosen template.

export interface TranscriptSegment {
  text: string;
  startMs: number;
  endMs: number;
}

/** What the Front End is already showing, so we update instead of duplicating. */
export interface CurrentVisualSummary {
  id: string;
  templateId: z.infer<typeof TemplateIdSchema>;
  mode: z.infer<typeof ModeSchema>;
  title: string;
  updatedAtMs: number;
}

export interface InformationContext {
  /** Recent transcript window, oldest first. Ephemeral: never log or persist. */
  segments: TranscriptSegment[];
  currentVisuals: CurrentVisualSummary[];
  /** Class subject from the session, when the user set one. */
  subjectHint?: z.infer<typeof SubjectSchema>;
  nowMs: number;
}

export const TargetSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create") }),
  z.object({ action: z.literal("update"), visualId: z.string().min(1).max(100) }),
]);

export const InformationDecisionSchema = z.object({
  subject: SubjectSchema,
  templateId: TemplateIdSchema,
  mode: ModeSchema,
  target: TargetSchema,
  /** Short heading for the visual, e.g. "Supply and demand". */
  title: z.string().trim().min(1).max(80),
  confidence: z.number().min(0).max(1),
  sourceSpan: z.object({ startMs: z.number(), endMs: z.number() }),
  /** Which classifier produced this, for latency/accuracy metrics. */
  source: z.enum(["model", "heuristic"]),
});
export type InformationDecision = z.infer<typeof InformationDecisionSchema>;

export type InformationError =
  | { kind: "no-template" }
  | { kind: "low-confidence"; confidence: number }
  | { kind: "invalid-output"; issues: string[] }
  | { kind: "model-unavailable"; reason: "timeout" | "error" }
  | { kind: "aborted" };

export interface InformationAgent {
  classify(
    ctx: InformationContext,
    signal: AbortSignal,
  ): Promise<Result<InformationDecision, InformationError>>;
}

/** Below this, emit nothing rather than guess (CLAUDE.md "LLM extraction"). */
export const DEFAULT_MIN_CONFIDENCE = 0.5;

/** A dynamic visual of the same template updated within this window gets updated, not duplicated. */
export const UPDATE_WINDOW_MS = 3 * 60_000;
