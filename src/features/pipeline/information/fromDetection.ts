import type { DetectionSignal } from "../../../detection";
import { SubjectSchema } from "../templates/schema";
import type { CurrentVisualSummary, InformationContext, TranscriptSegment } from "./types";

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
  /**
   * The separate transcript segments the caller received, oldest first. Detection's
   * `windowText` joins its window with spaces, which runs separate statements
   * together ("the integral of 5x" + "5 + 4" reads as "5x 5 + 4"), and hides which
   * one is newest. When given, the segments inside the window's time span are used
   * instead; `windowText` is the fallback.
   */
  transcript: readonly TranscriptSegment[] = [],
): InformationContext {
  const subject = SubjectSchema.safeParse(trigger.subject);
  const inWindow = transcript.filter((s) => s.startMs >= trigger.startMs && s.endMs <= trigger.endMs);
  return {
    segments:
      inWindow.length > 0
        ? inWindow.map(({ text, startMs, endMs }) => ({ text, startMs, endMs }))
        : [{ text: trigger.windowText, startMs: trigger.startMs, endMs: trigger.endMs }],
    currentVisuals,
    ...(subject.success ? { subjectHint: subject.data } : {}),
    nowMs,
  };
}
