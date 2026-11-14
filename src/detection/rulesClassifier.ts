// Deterministic, offline classifier built on the prefilter's rules. It is the fallback when no
// LLM is available, and a cheap baseline to compare the LLM against. No network, no randomness.

import type { Classifier, ClassifierInput, ClassifierOutput } from "./classifier";
import type { Subject, VisualType } from "./contracts";
import { shouldEscalate } from "./prefilter";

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

function distinct(words: readonly string[], max = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of words) {
    const word = raw.trim();
    if (word.length < 2 || word.length > 40 || seen.has(word.toLowerCase())) continue;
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
  const keywords = distinct(
    latest.matches.filter((m) => m.rule !== "symbolic-expression").map((m) => text.slice(m.start, m.end)),
  );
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
