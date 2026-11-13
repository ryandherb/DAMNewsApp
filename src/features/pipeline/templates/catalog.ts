import type { z } from "zod";
import {
  EconGraphPayloadSchema,
  HistoryTimelinePayloadSchema,
  MathFormulaPayloadSchema,
  MathGraphPayloadSchema,
  type Mode,
  type Subject,
  type TemplateId,
} from "./schema";

/** Subset of the Front End's VisualKind that templates render as. */
export type TemplateVisualKind = "equation" | "graph" | "timeline";

export interface TemplateCue {
  pattern: RegExp;
  weight: number;
}

export interface TemplateDefinition {
  id: TemplateId;
  subject: Subject;
  visualKind: TemplateVisualKind;
  label: string;
  /** One line for the Information Agent prompt: when to pick this template. */
  useWhen: string;
  modes: readonly Mode[];
  defaultMode: Mode;
  /** One line for the prompt: what makes an instance dynamic. */
  dynamicWhen: string | null;
  payloadSchema: z.ZodType;
  /** Phrasing cues for the offline heuristic classifier. Never sent to a model. */
  cues: readonly TemplateCue[];
}

const NUMBER_WORD =
  "(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|\\d+(?:\\.\\d+)?)";

export const TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: "math.formula",
    subject: "math",
    visualKind: "equation",
    label: "Math formula (LaTeX)",
    useWhen:
      "The lecturer states or derives an equation, identity, or formula to be written out (e.g. the quadratic formula, a derivative rule).",
    modes: ["static"],
    defaultMode: "static",
    dynamicWhen: null,
    payloadSchema: MathFormulaPayloadSchema,
    cues: [
      { pattern: /\b(equals?|is equal to)\b/i, weight: 2 },
      { pattern: /\b(squared|cubed|to the power of|square root|over)\b/i, weight: 1.5 },
      { pattern: /\b(formula|equation|identity|theorem)\b/i, weight: 2 },
      { pattern: /\b(derivative|integral|limit|sum of|factor(?:ed|ise|ize)?)\b/i, weight: 1.5 },
      { pattern: /\b(plus|minus|times|divided by)\b/i, weight: 0.5 },
      { pattern: /[=^√∫]|\d\s*[-+*/]\s*\d/, weight: 2 },
    ],
  },
  {
    id: "math.graph",
    subject: "math",
    visualKind: "graph",
    label: "Math graph (function plot)",
    useWhen:
      "The lecturer describes the shape or plot of a mathematical function: parabolas, lines, slopes, intercepts, asymptotes.",
    modes: ["static", "dynamic"],
    defaultMode: "static",
    dynamicWhen:
      "A parameter is varied or the plot is built up step by step (\"as a increases the parabola narrows\", \"now add a second line\").",
    payloadSchema: MathGraphPayloadSchema,
    cues: [
      { pattern: /\b(graph|plot|sketch|draw)\b/i, weight: 2.5 },
      { pattern: /\b(parabola|hyperbola|line|curve|asymptote|sine wave|cosine)\b/i, weight: 1.5 },
      { pattern: /\b(slope|intercept|vertex|x-axis|y-axis|axis|origin|crosses)\b/i, weight: 2 },
      { pattern: /\b(f of x|y equals|function)\b/i, weight: 1 },
      { pattern: /\b(increasing|decreasing|concave|maximum|minimum)\b/i, weight: 1 },
    ],
  },
  {
    id: "econ.graph",
    subject: "econ",
    visualKind: "graph",
    label: "Economics graph (supply/demand, cost curves)",
    useWhen:
      "The lecturer describes an economics diagram: supply and demand, equilibrium, cost or revenue curves, surplus, shifts in a market.",
    modes: ["static", "dynamic"],
    defaultMode: "static",
    dynamicWhen:
      "A curve shifts or the market changes over the explanation (\"if demand increases the curve shifts right\", \"a tax moves supply up\").",
    payloadSchema: EconGraphPayloadSchema,
    cues: [
      { pattern: /\b(supply|demand)\b/i, weight: 2.5 },
      { pattern: /\b(equilibrium|surplus|shortage|deadweight loss|price ceiling|price floor)\b/i, weight: 2.5 },
      { pattern: /\b(marginal|average total|fixed|variable) (cost|revenue|benefit)\b/i, weight: 2.5 },
      { pattern: /\b(price|quantity|market|elasticity|consumers?|producers?)\b/i, weight: 1 },
      { pattern: /\b(curve|graph|shifts?)\b/i, weight: 1 },
    ],
  },
  {
    id: "history.timeline",
    subject: "history",
    visualKind: "timeline",
    label: "History timeline",
    useWhen:
      "The lecturer narrates dated events in sequence: wars, treaties, reigns, revolutions, periods.",
    modes: ["static", "dynamic"],
    defaultMode: "dynamic",
    dynamicWhen:
      "The narration is still adding events (the usual case in a lecture); static only for a complete recap of a closed period.",
    payloadSchema: HistoryTimelinePayloadSchema,
    cues: [
      { pattern: /\b(in|by|until|from|around) (1[0-9]{3}|20[0-9]{2}|[1-9][0-9]{1,2} ?(BC|BCE|AD|CE))\b/i, weight: 2.5 },
      { pattern: /\b(1[0-9]{3}|20[0-9]{2})s?\b/, weight: 1 },
      { pattern: /\b(century|decade|era|dynasty|empire|reign|period)\b/i, weight: 1.5 },
      { pattern: /\b(war|treaty|revolution|battle|assassinat\w*|independence|invasion|declared)\b/i, weight: 2 },
      { pattern: /\b(king|queen|emperor|president|archduke)\b/i, weight: 1 },
      { pattern: new RegExp(`\\b(${NUMBER_WORD} years? later|afterwards|shortly after|that same year)\\b`, "i"), weight: 1 },
    ],
  },
];

const BY_ID = new Map<TemplateId, TemplateDefinition>(TEMPLATES.map((t) => [t.id, t]));

export function getTemplate(id: TemplateId): TemplateDefinition {
  const template = BY_ID.get(id);
  if (!template) throw new Error(`Template not in catalog: ${id}`);
  return template;
}

export function templatesForSubject(subject: Subject): TemplateDefinition[] {
  return TEMPLATES.filter((t) => t.subject === subject);
}
