import { z } from "zod";

// Templates catalog schemas. Pure TS + zod (no React, no browser APIs) so this file
// can move to shared/ unchanged once the workspaces exist.

export const SubjectSchema = z.enum(["math", "econ", "history"]);
export type Subject = z.infer<typeof SubjectSchema>;

export const TemplateIdSchema = z.enum([
  "math.formula",
  "math.graph",
  "econ.graph",
  "history.timeline",
]);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

/**
 * static: drawn once and done (a formula, a fixed plot).
 * dynamic: expected to change as the lecture continues (a curve shifts, a
 * timeline gains events), so later triggers should update it in place.
 * A property of the instance, not a separate template.
 */
export const ModeSchema = z.enum(["static", "dynamic"]);
export type Mode = z.infer<typeof ModeSchema>;

// Bounds keep a bad model response from producing a huge payload.
const LIMITS = {
  label: 80,
  latex: 500,
  expression: 200,
  curves: 6,
  points: 50,
  markers: 10,
  events: 30,
} as const;

const label = z.string().trim().min(1).max(LIMITS.label);
// zod 4's z.number() already rejects NaN and ±Infinity.
const finite = z.number();

const AxisSchema = z.object({
  label,
  min: finite,
  max: finite,
});

const PointSchema = z.object({ x: finite, y: finite });

export const MathFormulaPayloadSchema = z.object({
  latex: z.string().trim().min(1).max(LIMITS.latex),
  /** How the lecturer said it; feeds the text alternative. */
  spokenForm: z.string().trim().max(300).optional(),
});

export const MathGraphPayloadSchema = z.object({
  xAxis: AxisSchema,
  yAxis: AxisSchema,
  curves: z
    .array(
      z.object({
        label,
        /** Expression in x, e.g. "x^2 - 2x + 1". Evaluated by the renderer, never eval()'d. */
        expression: z.string().trim().min(1).max(LIMITS.expression),
      }),
    )
    .min(1)
    .max(4),
  points: z.array(PointSchema.extend({ label: label.optional() })).max(20).default([]),
});

export const EconCurveRoleSchema = z.enum(["demand", "supply", "cost", "revenue", "other"]);

export const EconGraphPayloadSchema = z.object({
  xAxis: AxisSchema,
  yAxis: AxisSchema,
  curves: z
    .array(
      z.object({
        label,
        role: EconCurveRoleSchema,
        points: z.array(PointSchema).min(2).max(LIMITS.points),
      }),
    )
    .min(1)
    .max(LIMITS.curves),
  /** e.g. D1 → D2 when "demand increases". Labels must name curves above. */
  shifts: z.array(z.object({ from: label, to: label })).max(4).default([]),
  /** e.g. equilibrium point. */
  markers: z.array(PointSchema.extend({ label })).max(LIMITS.markers).default([]),
});

export const HistoryTimelinePayloadSchema = z.object({
  events: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(120),
        /** As displayed: "1914", "July 1914", "c. 500 BCE". */
        dateLabel: z.string().trim().min(1).max(40),
        /** Sortable year; negative for BCE, fractional for months. */
        sortKey: finite,
      }),
    )
    .min(1)
    .max(LIMITS.events),
});

export type MathFormulaPayload = z.infer<typeof MathFormulaPayloadSchema>;
export type MathGraphPayload = z.infer<typeof MathGraphPayloadSchema>;
export type EconGraphPayload = z.infer<typeof EconGraphPayloadSchema>;
export type HistoryTimelinePayload = z.infer<typeof HistoryTimelinePayloadSchema>;

export interface TemplatePayloads {
  "math.formula": MathFormulaPayload;
  "math.graph": MathGraphPayload;
  "econ.graph": EconGraphPayload;
  "history.timeline": HistoryTimelinePayload;
}

/** A filled template: what the Generation Agent hands to validation, then the Front End. */
export type FilledTemplate = {
  [K in TemplateId]: { templateId: K; payload: TemplatePayloads[K] };
}[TemplateId];
