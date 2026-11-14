// Deterministic, offline classifier built on the prefilter's rules. It is the fallback when no
// LLM is available, and a cheap baseline to compare the LLM against. No network, no randomness.

import type { Classifier, ClassifierInput, ClassifierOutput } from "./classifier";
import type { Subject, VisualType } from "./contracts";
import { shouldEscalate, type PrefilterMatch } from "./prefilter";

const STRONG = new Set([
  "math-vocabulary",
  "graph-vocabulary",
  "econ-vocabulary",
  "timeline-vocabulary",
  "variable-speech",
  "symbolic-expression",
]);

// Extra subject hints the prefilter doesn't carry (it only decides "escalate or not").
const ECON_WORDS = /\b(profit|revenue|costs?|gdp|prices?|inflation|tax(es)?|utility|output|income|market)\b/i;
const HISTORY_WORDS = /\b(war|wars|revolution|empire|republic|emperor|dynasty|treaty|reconstruction|industrial)\b/i;
const YEAR = /\b(1[0-9]{3}|20[0-9]{2})\b|\b\d{1,4}\s*(bc|bce|ad|ce)\b/gi;

const DYNAMIC_VERB = /\b(shift\w*|move[sd]?|add(s|ed)?|change[sd]?|extend\w*|raise[sd]?|lower(s|ed)?|increase[sd]?|decrease[sd]?|flip\w*|rotate\w*)\b/i;
const REFERENT = /\b(it|that|this|them|those)\b/i;
// Change language that needs no referent: "what happens if", "now shift ...", "increase the price".
const CHANGE_PHRASE = /\bwhat happens (if|when)\b|\bnow (shift|move|change|raise|lower|increase|decrease)\w*\b|\b(increase|decrease)[sd]?\b/i;

/** The change phrase in `text`, or undefined if it has none. */
function changeLanguage(text: string): string | undefined {
  const phrase = CHANGE_PHRASE.exec(text)?.[0];
  if (phrase !== undefined) return phrase;
  const verb = DYNAMIC_VERB.exec(text)?.[0];
  return verb !== undefined && REFERENT.test(text) ? verb : undefined;
}

const NONE: ClassifierOutput = {
  shouldVisualize: false,
  subject: "other",
  visualType: "none",
  modeHint: "static",
  confidence: 0,
  keywords: [],
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pickSubject(reasons: ReadonlySet<string>, text: string): Subject {
  const econ = (reasons.has("econ-vocabulary") ? 2.5 : 0) + (ECON_WORDS.test(text) ? 1 : 0);
  const history =
    (reasons.has("timeline-vocabulary") ? 2 : 0) + (reasons.has("year") ? 1 : 0) + (HISTORY_WORDS.test(text) ? 1 : 0);
  const math =
    (reasons.has("math-vocabulary") ? 2 : 0) +
    (reasons.has("variable-speech") ? 2 : 0) +
    (reasons.has("symbolic-expression") ? 1 : 0) +
    (reasons.has("operator-words") ? 0.5 : 0) +
    (reasons.has("math-concept") ? 1 : 0);
  if (econ === 0 && history === 0 && math === 0) return "other";
  if (econ >= history && econ >= math) return "econ";
  return history > math ? "history" : "math";
}

function pickVisualType(reasons: ReadonlySet<string>, text: string): VisualType {
  // Curve/axis/plot language wins over a stated equation (see __fixtures__/LABELING.md).
  if (reasons.has("graph-vocabulary")) return "graph";
  const years = text.match(YEAR)?.length ?? 0;
  if (reasons.has("timeline-vocabulary") || years >= 2) return "timeline";
  if (
    reasons.has("operator-words") ||
    reasons.has("symbolic-expression") ||
    reasons.has("variable-speech") ||
    reasons.has("math-vocabulary") ||
    reasons.has("math-concept")
  ) {
    return "formula";
  }
  return "none";
}

// Rules that fire inside a spoken expression ("x equals negative b plus ..."), as opposed to rules
// that name it ("quadratic formula").
const EXPRESSION_RULES = new Set(["operator-words", "variable-speech", "symbolic-expression"]);
const SENTENCE_END = /[.?!](?=\s|$)/g;
const MAX_EXPRESSION = 200;

/**
 * The whole spoken expression as one span: from the first expression match to the end of its
 * sentence. Prefilter matches alone are fragments ("equals", "plus", "minus") that skip the words
 * between them ("negative b", "4AC over 2A"). Undefined when no expression rule fired.
 */
export function expressionSpan(
  matches: readonly PrefilterMatch[],
  text: string,
): { start: number; end: number } | undefined {
  const inExpression = matches.filter((m) => EXPRESSION_RULES.has(m.rule));
  const first = inExpression[0];
  if (first === undefined) return undefined;
  const lastEnd = Math.max(...inExpression.map((m) => m.end));
  SENTENCE_END.lastIndex = lastEnd;
  const end = SENTENCE_END.exec(text)?.index ?? text.trimEnd().length;
  return { start: first.start, end: Math.min(end, first.start + MAX_EXPRESSION) };
}

function distinct(words: readonly string[], max = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of words) {
    const word = raw.trim();
    if (word.length < 2 || word.length > MAX_EXPRESSION || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    out.push(word);
    if (out.length === max) break;
  }
  return out;
}

export function classifyByRules(input: ClassifierInput): ClassifierOutput {
  const text = input.latestText;
  const latest = shouldEscalate(text);
  const change = changeLanguage(text);

  // "now shift it right": change language in the newest chunk, and a prior signal in the same
  // subject to modify. The subject comes from the whole window, since the follow-up itself
  // ("move it left") usually carries no subject words.
  if (change !== undefined && input.recentSignals.length > 0) {
    const onWindow = shouldEscalate(input.windowText);
    const subject = pickSubject(new Set(onWindow.reasons), input.windowText);
    const prior = [...input.recentSignals].reverse().find((s) => s.subject === subject);
    if (prior !== undefined) {
      const visualType = latest.escalate ? pickVisualType(new Set(latest.reasons), text) : "none";
      return {
        shouldVisualize: true,
        subject,
        visualType: visualType === "none" ? prior.visualType : visualType,
        modeHint: "dynamic",
        confidence: 0.75,
        keywords: [change],
        followsSignalId: prior.id,
      };
    }
  }

  if (!latest.escalate) return NONE;
  const reasons = new Set(latest.reasons);
  const visualType = pickVisualType(reasons, text);
  if (visualType === "none") return NONE;
  let score = 0;
  for (const reason of reasons) score += STRONG.has(reason) ? 0.3 : 0.15;
  // Several dates in one chunk ("1961 ... 1963 ... 1989") read as a sequence of events: count
  // them as strong timeline evidence, not one weak "year" cue.
  if (visualType === "timeline" && reasons.has("year") && (text.match(YEAR)?.length ?? 0) >= 2) score += 0.15;
  const expression = visualType === "formula" ? expressionSpan(latest.matches, text) : undefined;
  const keywords = distinct([
    ...(expression === undefined ? [] : [text.slice(expression.start, expression.end)]),
    ...latest.matches
      .filter((m) => m.rule !== "symbolic-expression")
      .filter((m) => expression === undefined || m.end <= expression.start || m.start >= expression.end)
      .map((m) => text.slice(m.start, m.end)),
  ]);
  return {
    shouldVisualize: true,
    subject: pickSubject(reasons, text),
    visualType,
    modeHint: "static",
    confidence: round2(Math.min(0.95, 0.3 + score)),
    keywords: keywords.length > 0 ? keywords : distinct(latest.matches.map((m) => text.slice(m.start, m.end))),
  };
}

export function createRulesClassifier(): Classifier {
  return { classify: async (input) => ({ ok: true, value: classifyByRules(input) }) };
}
