import { assertNever } from "../pipeline/result";
import type { LiveVisual } from "../protocol";
import type { PrototypeVisual, VisualKind } from "../visuals/visualsState";

// TEMPORARY bridge until TEC-20: the stage still renders PrototypeVisual. Formulas
// render for real through KatexEquation; graphs and timelines show their title and
// this text description. The description is deterministic, never model-written.

export const DEMO_NOTICE = "Placeholder example: the Generation Agent isn't built yet, so this is not what the lecturer said.";

const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function describeLive(visual: LiveVisual): string {
  const { filled } = visual;
  switch (filled.templateId) {
    case "math.formula":
      return filled.payload.spokenForm ?? "Formula.";
    case "math.graph": {
      const { xAxis, curves, points } = filled.payload;
      const marks = points.map((p) => p.label ?? `(${fmt(p.x)}, ${fmt(p.y)})`);
      return [
        `Graph of ${curves.map((c) => c.label).join(", ")} for ${xAxis.label} from ${fmt(xAxis.min)} to ${fmt(xAxis.max)}.`,
        marks.length > 0 ? `Marked: ${marks.join(", ")}.` : "",
      ].join(" ").trim();
    }
    case "econ.graph": {
      const { xAxis, yAxis, curves, shifts, markers } = filled.payload;
      return [
        `${yAxis.label} against ${xAxis.label}, with ${curves.map((c) => `${c.label} (${c.role})`).join(", ")}.`,
        shifts.length > 0 ? `Shifts: ${shifts.map((s) => `${s.from} to ${s.to}`).join(", ")}.` : "",
        markers.length > 0 ? `Marked: ${markers.map((m) => `${m.label} at (${fmt(m.x)}, ${fmt(m.y)})`).join(", ")}.` : "",
      ].join(" ").replace(/\s+/g, " ").trim();
    }
    case "history.timeline":
      return `Timeline: ${filled.payload.events.map((e) => `${e.dateLabel}, ${e.label}`).join("; then ")}.`;
    default:
      return assertNever(filled);
  }
}

function kindOf(visual: LiveVisual): VisualKind {
  switch (visual.filled.templateId) {
    case "math.formula":
      return "equation";
    case "math.graph":
    case "econ.graph":
      return "graph";
    case "history.timeline":
      return "timeline";
    default:
      return assertNever(visual.filled);
  }
}

export function toPrototypeVisual(visual: LiveVisual): PrototypeVisual {
  const description = describeLive(visual);
  return {
    id: visual.id,
    kind: kindOf(visual),
    title: visual.title,
    description: visual.generator === "demo" ? `${DEMO_NOTICE} ${description}` : description,
    confidence: visual.confidence,
    ...(visual.filled.templateId === "math.formula" ? { latex: visual.filled.payload.latex } : {}),
  };
}
