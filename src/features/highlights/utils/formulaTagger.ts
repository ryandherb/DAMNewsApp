import type { PhraseSpan } from "../types";

// Finds spoken math: maximal runs of operands and operators. It uses only
// structural cues (operator words and symbols), never subject vocabulary, and
// favors precision: a missed formula is recovered later, a wrong one misleads.

type OpRole = "binary" | "either" | "prefix" | "postfix";

type Token =
  | { cls: "op"; role: OpRole; start: number; end: number }
  | { cls: "operand"; strong: boolean; weak: boolean; start: number; end: number }
  | { cls: "open" | "close" | "boundary" | "break"; start: number; end: number };

// Longest phrases first so "plus or minus" wins over "plus".
const OPERATOR_PHRASES: ReadonlyArray<readonly [readonly string[], OpRole]> = [
  [["to", "the", "power", "of"], "binary"],
  [["square", "root", "of"], "prefix"],
  [["natural", "log", "of"], "prefix"],
  [["plus", "or", "minus"], "binary"],
  [["divided", "by"], "binary"],
  [["raised", "to"], "binary"],
  [["less", "than"], "binary"],
  [["greater", "than"], "binary"],
  [["equal", "to"], "binary"],
  [["integral", "of"], "prefix"],
  [["derivative", "of"], "prefix"],
  [["sum", "of"], "prefix"],
  [["log", "of"], "prefix"],
  [["sine", "of"], "prefix"],
  [["cosine", "of"], "prefix"],
  [["tangent", "of"], "prefix"],
  [["equals"], "binary"],
  [["plus"], "binary"],
  [["times"], "binary"],
  [["over"], "binary"],
  [["minus"], "either"],
  [["squared"], "postfix"],
  [["cubed"], "postfix"],
];

const SYMBOL_OPS = new Map<string, OpRole>([
  ["=", "binary"],
  ["+", "binary"],
  ["×", "binary"],
  ["÷", "binary"],
  ["^", "binary"],
  ["*", "binary"],
  ["/", "binary"],
  ["<", "binary"],
  [">", "binary"],
  ["-", "either"],
  ["−", "either"],
  ["²", "postfix"],
  ["³", "postfix"],
]);

const GREEK = new Set([
  "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "kappa",
  "lambda", "mu", "nu", "xi", "pi", "rho", "sigma", "tau", "phi", "chi", "psi", "omega",
]);

const NUMBER_WORDS = new Set([
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen",
  "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy",
  "eighty", "ninety", "hundred", "thousand", "million",
]);

// Numbers with commas or decimals, then alphanumeric words (so "H2O" and "3x" stay
// whole), then single symbols. A "-" counts only when spaced or between digits, so
// hyphenated words ("x-axis") don't read as subtraction.
const TOKEN =
  /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+(?![A-Za-z0-9])|[A-Za-z0-9]+(?:'[A-Za-z]+)?|[=+−×÷^²³<>*\/()]|(?<=\s)-(?=\s)|(?<=\d)-(?=\d)|[.,;:!?]|\S/gu;

interface Raw {
  text: string;
  start: number;
  end: number;
}

function tokenize(text: string): Raw[] {
  return Array.from(text.matchAll(TOKEN), (m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

function matchPhrase(raws: readonly Raw[], i: number) {
  for (const [words, role] of OPERATOR_PHRASES) {
    if (words.every((w, k) => raws[i + k]?.text.toLowerCase() === w)) {
      return { length: words.length, role };
    }
  }
  return null;
}

function isChemical(word: string): boolean {
  return /\d/.test(word) && /^(?:[A-Z][a-z]?\d*){2,}$/.test(word);
}

function classify(raw: Raw): Token {
  const { text, start, end } = raw;
  const lower = text.toLowerCase();
  const role = SYMBOL_OPS.get(text);
  if (role) return { cls: "op", role, start, end };
  if (text === "(") return { cls: "open", start, end };
  if (text === ")") return { cls: "close", start, end };
  if (/^[.,;:!?]$/.test(text)) return { cls: "boundary", start, end };

  const strong = { cls: "operand", strong: true, weak: false, start, end } as const;
  if (/^\d[\d,]*(?:\.\d+)?$/.test(text)) return strong;
  if (/^\d+(?:\.\d+)?[a-z]$/i.test(text)) return strong;
  if (/^[a-z]\d+$/i.test(text)) return strong;
  if (/^[a-z]$/i.test(text)) {
    // "a" and "I" are ordinary English words; they only count as variables in context.
    return lower === "a" || lower === "i"
      ? { cls: "operand", strong: false, weak: true, start, end }
      : strong;
  }
  if (GREEK.has(lower) || isChemical(text)) return strong;
  if (NUMBER_WORDS.has(lower)) return { cls: "operand", strong: false, weak: false, start, end };
  return { cls: "break", start, end };
}

function classifyAll(raws: readonly Raw[]): Token[] {
  const tokens: Token[] = [];
  for (let i = 0; i < raws.length; ) {
    const phrase = matchPhrase(raws, i);
    const first = raws[i];
    if (phrase && first) {
      const last = raws[i + phrase.length - 1];
      if (last) {
        tokens.push({ cls: "op", role: phrase.role, start: first.start, end: last.end });
        i += phrase.length;
        continue;
      }
    }
    if (first) tokens.push(classify(first));
    i++;
  }
  return tokens;
}

function isRunToken(token: Token): boolean {
  return (
    token.cls === "op" || token.cls === "operand" || token.cls === "open" || token.cls === "close"
  );
}

// Drops edge tokens that can't begin or end an expression: leading binary or
// postfix operators, trailing operators that need a right operand, stray
// parentheses, and a dangling "a" or "I" that is most likely English.
function trim(tokens: readonly Token[], from: number, to: number, clean: boolean) {
  let lo = from;
  let hi = to;
  for (let changed = true; changed && lo < hi; ) {
    changed = false;
    const first = tokens[lo];
    const next = tokens[lo + 1];
    if (
      first &&
      (first.cls === "close" ||
        (first.cls === "op" && (first.role === "binary" || first.role === "postfix")) ||
        (first.cls === "operand" && first.weak && next?.cls === "operand"))
    ) {
      lo++;
      changed = true;
    }
    const last = tokens[hi - 1];
    const prev = tokens[hi - 2];
    if (
      lo < hi &&
      last &&
      (last.cls === "open" ||
        (last.cls === "op" && last.role !== "postfix") ||
        (last.cls === "operand" && last.weak && !(clean && prev?.cls === "operand")))
    ) {
      hi--;
      changed = true;
    }
  }
  return { lo, hi };
}

function isFormula(tokens: readonly Token[]): boolean {
  let ops = 0;
  let strong = false;
  for (const token of tokens) {
    if (token.cls === "op") ops++;
    if (token.cls === "operand" && token.strong) strong = true;
  }
  return tokens.length >= 3 && ops >= 1 && (strong || ops >= 2);
}

export function tagFormulas(text: string): PhraseSpan[] {
  const tokens = classifyAll(tokenize(text));
  const spans: PhraseSpan[] = [];

  for (let i = 0; i < tokens.length; ) {
    const head = tokens[i];
    if (!head || !isRunToken(head)) {
      i++;
      continue;
    }
    let end = i;
    while (end < tokens.length && isRunToken(tokens[end] as Token)) end++;
    const clean = end === tokens.length || tokens[end]?.cls === "boundary";
    const { lo, hi } = trim(tokens, i, end, clean);
    const run = tokens.slice(lo, hi);
    const first = run[0];
    const last = run[run.length - 1];
    if (first && last && isFormula(run)) {
      spans.push({ kind: "formula", start: first.start, end: last.end, source: "local" });
    }
    i = end;
  }
  return spans;
}
