import { describe, expect, it } from "vitest";
import { compileExpression, hasFiniteValue } from "./expression";

function evalAt(src: string, x: number): number {
  const compiled = compileExpression(src);
  if (!compiled.ok) throw new Error(`did not parse: ${compiled.error}`);
  return compiled.value(x);
}

describe("compileExpression", () => {
  it.each([
    ["x^2 - 2x + 1", 3, 4],
    ["2(x+1)", 2, 6],
    ["x(x-1)", 4, 12],
    ["-x^2", 3, -9],
    ["2x^2", 3, 18],
    ["x^-1", 4, 0.25],
    ["2^3^2", 0, 512],
    ["sqrt(x)", 9, 3],
    ["abs(x) + ln(e)", -2, 3],
    ["log(x)", 100, 2],
    ["2sin(x)", Math.PI / 2, 2],
    ["pi x", 2, 2 * Math.PI],
    ["10 - 3 - 2", 0, 5],
    ["12 / 3 / 2", 0, 2],
    [".5x", 4, 2],
    ["X + 1", 1, 2],
  ])("%s at x=%d is %d", (src, x, expected) => {
    expect(evalAt(src, x)).toBeCloseTo(expected);
  });

  it("returns NaN rather than throwing outside a function's domain", () => {
    expect(evalAt("sqrt(x)", -1)).toBeNaN();
  });

  it.each([
    "process.exit()",
    "x;y",
    "constructor",
    "y + 1",
    "(x + 1",
    "x + 1)",
    "sin x",
    "x +",
    "",
    "   ",
    "x ** 2",
    "1..2",
    "2 3",
    "x2",
    "x = 2",
    `${"(".repeat(30)}x${")".repeat(30)}`,
    `${"-".repeat(30)}x`,
    "x+".repeat(100) + "x",
  ])("rejects %j", (src) => {
    expect(compileExpression(src).ok).toBe(false);
  });

  it("never echoes the input in its error", () => {
    const result = compileExpression("secretword(x)");
    expect(!result.ok && result.error).not.toContain("secretword");
  });
});

describe("hasFiniteValue", () => {
  it("finds finite samples in range, and none where the function is undefined", () => {
    const sqrt = compileExpression("sqrt(x)");
    if (!sqrt.ok) throw new Error("parse");
    expect(hasFiniteValue(sqrt.value, -1, 4)).toBe(true);
    expect(hasFiniteValue(sqrt.value, -5, -1)).toBe(false);
  });
});
