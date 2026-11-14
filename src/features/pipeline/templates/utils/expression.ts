import { err, ok, type Result } from "../../result";

// Safe parser for math.graph curve expressions in x, e.g. "x^2 - 2x + 1".
// Recursive descent into a closure tree: no eval, no Function, no property access.
// The validator uses it to reject unplottable curves; the graph renderer can reuse
// it to sample points. Pure TS, no DOM.
//
// Grammar (whitespace ignored):
//   expr    := term (("+" | "-") term)*
//   term    := unary (("*" | "/") unary | implicit)*      implicit: 2x, 3(x+1), x(x-1), 2sin(x); never "2 3"
//   unary   := "-" unary | "+" unary | power
//   power   := atom ("^" unary)?                           right-associative; -x^2 = -(x^2)
//   atom    := number | "x" | constant | func "(" expr ")" | "(" expr ")"
//
// Error messages are fixed strings: expressions come from a model and must not be
// echoed into issues, which may be logged.

export type CompiledExpression = (x: number) => number;

/** Grammar summary for prompts and docs. */
export const EXPRESSION_GRAMMAR =
  "numbers, the variable x, + - * / ^, parentheses, implicit multiplication (2x, 3(x+1)), functions sin cos tan sqrt abs ln log exp, constants pi and e";

const MAX_LENGTH = 200;
const MAX_TOKENS = 120;
const MAX_DEPTH = 20;

const FUNCTIONS: Readonly<Record<string, (v: number) => number>> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
};

const CONSTANTS: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };

type Token =
  | { kind: "num"; value: number }
  | { kind: "x" }
  | { kind: "const"; value: number }
  | { kind: "func"; fn: (v: number) => number }
  | { kind: "op"; op: "+" | "-" | "*" | "/" | "^" }
  | { kind: "lparen" }
  | { kind: "rparen" };

class ParseError extends Error {}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src.charAt(i);
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const match = /^(?:\d+\.?\d*|\.\d+)/.exec(src.slice(i));
      if (!match) throw new ParseError("bad number");
      tokens.push({ kind: "num", value: Number(match[0]) });
      i += match[0].length;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      const word = (/^[a-zA-Z]+/.exec(src.slice(i)) ?? [""])[0].toLowerCase();
      i += word.length;
      if (word === "x") tokens.push({ kind: "x" });
      else if (Object.hasOwn(FUNCTIONS, word)) tokens.push({ kind: "func", fn: FUNCTIONS[word] as (v: number) => number });
      else if (Object.hasOwn(CONSTANTS, word)) tokens.push({ kind: "const", value: CONSTANTS[word] as number });
      else throw new ParseError("unknown identifier");
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") tokens.push({ kind: "op", op: ch });
    else if (ch === "(") tokens.push({ kind: "lparen" });
    else if (ch === ")") tokens.push({ kind: "rparen" });
    else throw new ParseError("unexpected character");
    i++;
    if (tokens.length > MAX_TOKENS) throw new ParseError("too long");
  }
  if (tokens.length > MAX_TOKENS) throw new ParseError("too long");
  return tokens;
}

function parse(tokens: Token[]): CompiledExpression {
  let pos = 0;
  let depth = 0;
  const peek = (): Token | undefined => tokens[pos];
  const isOp = (t: Token | undefined, ...ops: string[]): boolean => t?.kind === "op" && ops.includes(t.op);

  const enter = (): void => {
    if (++depth > MAX_DEPTH) throw new ParseError("too deeply nested");
  };

  function expr(): CompiledExpression {
    enter();
    let left = term();
    while (isOp(peek(), "+", "-")) {
      const op = (tokens[pos++] as { op: string }).op;
      const l = left;
      const r = term();
      left = op === "+" ? (x) => l(x) + r(x) : (x) => l(x) - r(x);
    }
    depth--;
    return left;
  }

  // A number can't start an implicit product: "2 3" or "1..2" is a typo, not 6 or 0.2.
  function startsImplicitFactor(t: Token | undefined): boolean {
    return t !== undefined && (t.kind === "x" || t.kind === "const" || t.kind === "func" || t.kind === "lparen");
  }

  function term(): CompiledExpression {
    let left = unary();
    for (;;) {
      const t = peek();
      if (isOp(t, "*", "/")) {
        pos++;
        const l = left;
        const r = unary();
        left = (t as { op: string }).op === "*" ? (x) => l(x) * r(x) : (x) => l(x) / r(x);
      } else if (startsImplicitFactor(t)) {
        // Implicit multiplication: 2x, 3(x+1), x(x-1), 2sin(x).
        const l = left;
        const r = power();
        left = (x) => l(x) * r(x);
      } else return left;
    }
  }

  function unary(): CompiledExpression {
    if (isOp(peek(), "-")) {
      pos++;
      enter();
      const inner = unary();
      depth--;
      return (x) => -inner(x);
    }
    if (isOp(peek(), "+")) {
      pos++;
      enter();
      const inner = unary();
      depth--;
      return inner;
    }
    return power();
  }

  function power(): CompiledExpression {
    const base = atom();
    if (!isOp(peek(), "^")) return base;
    pos++;
    enter();
    const exponent = unary();
    depth--;
    return (x) => Math.pow(base(x), exponent(x));
  }

  function atom(): CompiledExpression {
    const t = tokens[pos++];
    if (t === undefined) throw new ParseError("unexpected end");
    switch (t.kind) {
      case "num": {
        const v = t.value;
        return () => v;
      }
      case "const": {
        const v = t.value;
        return () => v;
      }
      case "x":
        return (x) => x;
      case "func": {
        if (peek()?.kind !== "lparen") throw new ParseError("function needs parentheses");
        pos++;
        const arg = expr();
        if (tokens[pos++]?.kind !== "rparen") throw new ParseError("unbalanced parentheses");
        const fn = t.fn;
        return (x) => fn(arg(x));
      }
      case "lparen": {
        const inner = expr();
        if (tokens[pos++]?.kind !== "rparen") throw new ParseError("unbalanced parentheses");
        return inner;
      }
      default:
        throw new ParseError("unexpected token");
    }
  }

  if (tokens.length === 0) throw new ParseError("empty");
  const result = expr();
  if (pos !== tokens.length) throw new ParseError("unexpected token");
  return result;
}

export function compileExpression(src: string): Result<CompiledExpression, string> {
  if (src.length > MAX_LENGTH) return err("expression is too long");
  try {
    return ok(parse(tokenize(src)));
  } catch (e) {
    if (e instanceof ParseError) return err(`expression ${e.message}`);
    throw e;
  }
}

/** True when the curve has at least one finite value across `samples` points of [min, max]. */
export function hasFiniteValue(fn: CompiledExpression, min: number, max: number, samples = 50): boolean {
  for (let i = 0; i <= samples; i++) {
    if (Number.isFinite(fn(min + ((max - min) * i) / samples))) return true;
  }
  return false;
}
