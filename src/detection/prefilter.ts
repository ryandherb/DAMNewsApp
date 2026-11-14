// Cheap, pure, synchronous gate that decides whether a window of transcript is worth
// escalating to the (slower, costlier) detector. Biased toward recall: a false escalate
// costs one extra downstream check, a false skip silently loses a visual.

interface Rule {
  reason: string;
  pattern: RegExp;
}

const RULES: readonly Rule[] = [
  {
    reason: "operator-words",
    pattern:
      /\b(equals?|equal to|squared?|cubed?|square roots?|raised to|to the power|divided by|plus|minus|times|to the (?:ex|x|n|y|why|negative)|percent(?:age)? change|rate of change|growth rate)\b/i,
  },
  {
    reason: "math-vocabulary",
    pattern:
      /\b(derivatives?|integral|integrate|differentiate|slope|tangent|limit|quadratic|parabola|para bola|polynomial|logarithm|exponential|sine|cosine|sign of|cosign|formula|variable|coefficient|theorem|dx)\b/i,
  },
  {
    // Named concepts whose standard formula is the visual, even when no symbols are spoken.
    // Weak on its own ("a series of events"); the classifier decides.
    reason: "math-concept",
    pattern:
      /\b(series|factorial|summation|sigma notation|expansion|matri(x|ces)|vectors?|determinant|eigen\w*|probabilit(y|ies)|variance|standard deviation|identity|binomial|logarithms?|log of|natural log|exponent|asymptote|vertex)\b/i,
  },
  {
    // The lecturer is about to state something formal: "the definition of", "is given by".
    reason: "definition-cue",
    pattern:
      /\b(definition of|defined as|is given by|(formula|equation|expression|identity|law|rule) (for|of)|written as|let's write( down)?|write (this|that|it) (down|out))\b/i,
  },
  {
    // Spoken letter variables as ASR renders them: "why equals", "ex squared".
    reason: "variable-speech",
    pattern: /\b(why|ex|y|x)\s+(equals?|squared?|cubed?|plus|minus)\b/i,
  },
  {
    reason: "symbolic-expression",
    pattern: /[a-z0-9)]\s*[=+^*/]\s*[a-z0-9(]|\d\s*-\s*\d/i,
  },
  {
    reason: "graph-vocabulary",
    pattern:
      /\b(graphs?|plot(ted|ting)?|axis|axes|curves?|vertical|horizontal|oscillat\w*|intercept|diagram|chart)\b/i,
  },
  {
    reason: "econ-vocabulary",
    pattern:
      /\b(supply|supplied|demand(ed)?|equilibrium|shortage|surplus|price (ceiling|floor)|elasticity|shifts?|shifted|marginal)\b/i,
  },
  {
    reason: "year",
    pattern: /\b(1[0-9]{3}|20[0-9]{2})\b|\b\d{1,4}\s*(bc|bce|ad|ce)\b/i,
  },
  {
    reason: "timeline-vocabulary",
    pattern:
      /\b(timeline|chronolog\w*|century|centuries|decade|era|period|phases?|first\b.*\bthen|followed (by|until)|(?:thousand|million|billion|hundred) years|years (?:ago|later|before|after))\b/i,
  },
];

export interface PrefilterMatch {
  /** Reason/rule name that produced this span. */
  rule: string;
  /** Character offset into the window text (inclusive). */
  start: number;
  /** Character offset into the window text (exclusive). */
  end: number;
}

export interface PrefilterResult {
  escalate: boolean;
  reasons: string[];
  matches: PrefilterMatch[];
}

function findMatches(rule: Rule, text: string): PrefilterMatch[] {
  const global = new RegExp(rule.pattern.source, rule.pattern.flags.replace("g", "") + "g");
  const found: PrefilterMatch[] = [];
  for (const m of text.matchAll(global)) {
    if (m[0].length === 0) continue;
    found.push({ rule: rule.reason, start: m.index, end: m.index + m[0].length });
  }
  return found;
}

export function shouldEscalate(windowText: string): PrefilterResult {
  const reasons: string[] = [];
  const matches: PrefilterMatch[] = [];
  for (const rule of RULES) {
    const found = findMatches(rule, windowText);
    if (found.length > 0) {
      reasons.push(rule.reason);
      matches.push(...found);
    }
  }
  matches.sort((a, b) => a.start - b.start || a.end - b.end);
  return { escalate: reasons.length > 0, reasons, matches };
}
