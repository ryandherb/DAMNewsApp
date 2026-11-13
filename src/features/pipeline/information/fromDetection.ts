import { SubjectSchema } from "../templates/schema";
import type { CurrentVisualSummary, InformationContext } from "./types";

/**
 * The fields of the Detection Agent's `DetectionSignal` (branch
 * `feature/detection-agent`, `src/detection/contracts.ts`) that the Information
 * Agent reads. Declared structurally so this module doesn't depend on that
 * branch: any `DetectionSignal` satisfies it. If Detection renames these
 * fields, the call site stops compiling, which is the point.
 */
export interface DetectionTrigger {
  /** Recent transcript the signal fired on. Ephemeral: never log or persist. */
  windowText: string;
  startMs: number;
  endMs: number;
  /** Detection's guess. "other" (or anything we have no template for) is ignored. */
  subject: string;
}

/**
 * Detection → Information hand-off. Detection only knows the transcript; the
 * session orchestrator adds what the Front End is showing (`currentVisuals`)
 * and the session clock (`nowMs`), so the Information Agent can update a
 * visual instead of duplicating it.
 *
 * Detection's `visualType` and `modeHint` are not passed on: the Information
 * Agent decides template and static/dynamic itself, from the same text.
 */
export function informationContextFromDetection(
  trigger: DetectionTrigger,
  currentVisuals: CurrentVisualSummary[],
  nowMs: number,
): InformationContext {
  const subject = SubjectSchema.safeParse(trigger.subject);
  return {
    segments: [{ text: trigger.windowText, startMs: trigger.startMs, endMs: trigger.endMs }],
    currentVisuals,
    ...(subject.success ? { subjectHint: subject.data } : {}),
    nowMs,
  };
}
