// Saves each class's visuals and favorites on this device. Only Visual data is
// stored, never transcript text or audio (CLAUDE.md, "Privacy and security").
// Stored data is parsed back through a schema: anything malformed is dropped.
import { z } from "zod";
import { emptyVisuals, type PrototypeVisual, type VisualsState } from "./visualsState";

const finite = z.number().finite();
const point = z.tuple([finite, finite]);

const SketchSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("function"),
    x: point,
    y: point,
    points: z.array(point).max(500),
    xTicks: z.array(finite).max(40),
    marks: z.array(z.object({ x: finite, y: finite, label: z.string().max(40) })).max(20),
  }),
  z.object({
    type: z.literal("timeline"),
    events: z.array(z.object({ when: z.string().max(40), what: z.string().max(60) })).max(12),
  }),
  z.object({ type: z.literal("steps"), steps: z.array(z.string().max(40)).max(10) }),
]);

const VisualSchema = z.object({
  id: z.string().min(1).max(100),
  kind: z.enum(["graph", "equation", "table", "flowchart", "timeline", "conceptMap", "termCard"]),
  title: z.string().max(200),
  description: z.string().max(1000),
  confidence: z.number().min(0).max(1),
  latex: z.string().max(2000).optional(),
  sketch: SketchSchema.optional(),
});

const StoredSchema = z.object({
  visuals: z.array(VisualSchema).max(500),
  pinned: z.array(z.string()).max(500),
});

const key = (classId: string) => `class-visuals:${classId}`;

function toState(visuals: PrototypeVisual[], pinned: string[]): VisualsState {
  const byId: Record<string, PrototypeVisual> = {};
  for (const v of visuals) byId[v.id] = v;
  return {
    byId,
    order: visuals.map((v) => v.id).filter((id, i, all) => all.indexOf(id) === i),
    pinned: pinned.filter((id) => id in byId),
    selectedId: null,
  };
}

export function loadClassVisuals(classId: string): VisualsState {
  try {
    const raw = localStorage.getItem(key(classId));
    if (!raw) return emptyVisuals;
    const parsed = StoredSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return emptyVisuals;
    // Optional fields absent in storage stay absent (exactOptionalPropertyTypes-safe).
    const visuals = parsed.data.visuals.map((v) => {
      const { latex, sketch, ...rest } = v;
      return {
        ...rest,
        ...(latex !== undefined ? { latex } : {}),
        ...(sketch !== undefined ? { sketch } : {}),
      };
    });
    return toState(visuals, parsed.data.pinned);
  } catch {
    return emptyVisuals;
  }
}

export function saveClassVisuals(classId: string, state: VisualsState) {
  try {
    const visuals = state.order.flatMap((id) => state.byId[id] ?? []);
    localStorage.setItem(key(classId), JSON.stringify({ visuals, pinned: state.pinned }));
  } catch {
    // Storage can be full or blocked; the visuals just won't persist.
  }
}

export function removeClassVisuals(classId: string) {
  try {
    localStorage.removeItem(key(classId));
  } catch {
    // Nothing to clean up if storage is unavailable.
  }
}
