import type { DetectionSignal } from "../../../detection";
import { SubjectSchema } from "../templates/schema";
import type { CurrentVisualSummary, InformationContext } from "./types";

/**
 * The fields of the Detection Agent's `DetectionSignal` (`src/detection/contracts.ts`)
 * that the Information Agent reads. A `Pick`, so if Detection renames one of
 * these fields this file stops compiling instead of silently reading undefined.
 * `windowText` is the transcript: ephemeral, never log or persist it.
 */
export type DetectionTrigger = Pick<DetectionSignal, "windowText" | "startMs" | "endMs" | "subject">;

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
