import type { Mode, TemplateId } from "../../templates/schema";
import {
  UPDATE_WINDOW_MS,
  type CurrentVisualSummary,
  type InformationContext,
  type TranscriptSegment,
} from "./types";

export function sourceSpan(segments: TranscriptSegment[]): { startMs: number; endMs: number } {
  const first = segments[0];
  const last = segments[segments.length - 1];
  return { startMs: first?.startMs ?? 0, endMs: last?.endMs ?? 0 };
}

export function windowText(segments: TranscriptSegment[]): string {
  return segments.map((s) => s.text.trim()).filter(Boolean).join(" ");
}

/**
 * The visual a new trigger should update, if any: the most recently updated
 * dynamic visual of the same template, inside the update window.
 */
export function findUpdateCandidate(
  ctx: InformationContext,
  templateId: TemplateId,
  mode: Mode,
): CurrentVisualSummary | null {
  if (mode !== "dynamic") return null;
  let best: CurrentVisualSummary | null = null;
  for (const v of ctx.currentVisuals) {
    if (v.templateId !== templateId || v.mode !== "dynamic") continue;
    if (ctx.nowMs - v.updatedAtMs > UPDATE_WINDOW_MS) continue;
    if (!best || v.updatedAtMs > best.updatedAtMs) best = v;
  }
  return best;
}
