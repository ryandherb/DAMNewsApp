import { renderLatex } from "../../visuals/utils/renderLatex";
import { assertNever, err, ok, type Result } from "../result";
import { getTemplate } from "./catalog";
import { compileExpression, hasFiniteValue } from "./utils/expression";
import type {
  EconGraphPayload,
  FilledTemplate,
  HistoryTimelinePayload,
  MathFormulaPayload,
  MathGraphPayload,
  TemplateId,
} from "./schema";

export interface TemplateValidationError {
  templateId: TemplateId;
  layer: "structural" | "semantic";
  issues: string[];
}

/**
 * Both validation layers from CLAUDE.md for a template payload: zod structure,
 * then semantic checks. Returns a normalized payload (e.g. timeline sorted).
 * The Generation Agent calls this before anything reaches the Front End.
 *
 * Formulas are parsed with the same `renderLatex` the Front End's KatexEquation
 * uses, so anything that passes here is guaranteed to render there.
 */
export function validateTemplatePayload(
  templateId: TemplateId,
  payload: unknown,
): Result<FilledTemplate, TemplateValidationError> {
  const parsed = getTemplate(templateId).payloadSchema.safeParse(payload);
  if (!parsed.success) {
    return err({
      templateId,
      layer: "structural",
      issues: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    });
  }
  const filled = { templateId, payload: parsed.data } as FilledTemplate;
  const issues = semanticIssues(filled);
  if (issues.length > 0) return err({ templateId, layer: "semantic", issues });
  return ok(normalize(filled));
}

function semanticIssues(filled: FilledTemplate): string[] {
  switch (filled.templateId) {
    case "math.formula":
      return formulaIssues(filled.payload);
    case "math.graph":
      return mathGraphIssues(filled.payload);
    case "econ.graph":
      return econGraphIssues(filled.payload);
    case "history.timeline":
      return timelineIssues(filled.payload);
    default:
      return assertNever(filled);
  }
}

function normalize(filled: FilledTemplate): FilledTemplate {
  if (filled.templateId !== "history.timeline") return filled;
  const events = [...filled.payload.events].sort((a, b) => a.sortKey - b.sortKey);
  return { templateId: filled.templateId, payload: { ...filled.payload, events } };
}

// Commands that fetch, link, or define macros. KaTeX with trust:false blocks most of
// these anyway; rejecting early keeps hostile output out of state entirely.
const FORBIDDEN_LATEX = /\\(href|url|includegraphics|def|newcommand|renewcommand|html\w*|input|include)\b/;

function formulaIssues(p: MathFormulaPayload): string[] {
  const issues: string[] = [];
  if (FORBIDDEN_LATEX.test(p.latex)) return ["latex: uses a forbidden command"];
  // KaTeX's message quotes the source, which is model output: keep it out of issues
  // (issues may be logged) and report a fixed string instead.
  if (!renderLatex(p.latex).ok) issues.push("latex: does not parse in KaTeX");
  return issues;
}

function axisIssues(name: string, axis: { min: number; max: number }): string[] {
  return axis.min < axis.max ? [] : [`${name}: min must be less than max`];
}

function mathGraphIssues(p: MathGraphPayload): string[] {
  const xIssues = axisIssues("xAxis", p.xAxis);
  const issues = [...xIssues, ...axisIssues("yAxis", p.yAxis), ...duplicateLabels(p.curves.map((c) => c.label))];
  // The renderer samples each curve with the same parser; reject what it can't plot.
  // Fixed messages only: the expression is model output.
  p.curves.forEach((curve, i) => {
    const compiled = compileExpression(curve.expression);
    if (!compiled.ok) issues.push(`curves.${i}.expression: does not parse`);
    else if (xIssues.length === 0 && !hasFiniteValue(compiled.value, p.xAxis.min, p.xAxis.max)) {
      issues.push(`curves.${i}.expression: no finite values in the x-axis range`);
    }
  });
  return issues;
}

function econGraphIssues(p: EconGraphPayload): string[] {
  const issues = [
    ...axisIssues("xAxis", p.xAxis),
    ...axisIssues("yAxis", p.yAxis),
    ...duplicateLabels(p.curves.map((c) => c.label)),
  ];
  const labels = new Set(p.curves.map((c) => c.label));
  for (const s of p.shifts) {
    if (!labels.has(s.from)) issues.push(`shifts: unknown curve "${s.from}"`);
    if (!labels.has(s.to)) issues.push(`shifts: unknown curve "${s.to}"`);
  }
  return issues;
}

function timelineIssues(p: HistoryTimelinePayload): string[] {
  const keys = p.events.map((e) => `${e.sortKey}|${e.label.toLowerCase()}`);
  return new Set(keys).size === keys.length ? [] : ["events: duplicate event"];
}

function duplicateLabels(labels: string[]): string[] {
  return new Set(labels).size === labels.length ? [] : ["curves: labels must be unique"];
}
