import { describe, expect, it } from "vitest";
import { parseEvalArgs } from "./args";

describe("parseEvalArgs", () => {
  it("defaults to the cases set and the rules classifier", () => {
    expect(parseEvalArgs([])).toEqual({ ok: true, value: { set: "cases", classifier: "rules", sweep: false, noCache: false } });
  });

  it("accepts --flag=value and --flag value", () => {
    expect(parseEvalArgs(["--classifier=mock", "--set", "holdout"])).toEqual({
      ok: true,
      value: { set: "holdout", classifier: "mock", sweep: false, noCache: false },
    });
    expect(parseEvalArgs(["--set=all", "--classifier", "rules"])).toEqual({ ok: true, value: { set: "all", classifier: "rules", sweep: false, noCache: false } });
  });

  it("rejects unknown values, missing values and unknown flags", () => {
    expect(parseEvalArgs(["--set=nope"]).ok).toBe(false);
    expect(parseEvalArgs(["--classifier=llm"]).ok).toBe(false);
    expect(parseEvalArgs(["--set"]).ok).toBe(false);
    expect(parseEvalArgs(["--bogus"]).ok).toBe(false);
  });

  it("accepts --classifier=live", () => {
    expect(parseEvalArgs(["--classifier=live"])).toMatchObject({ ok: true, value: { classifier: "live" } });
  });

  it("parses --trace in both forms and rejects it without an id", () => {
    expect(parseEvalArgs(["--trace", "math-eq-01"])).toMatchObject({ ok: true, value: { trace: "math-eq-01" } });
    expect(parseEvalArgs(["--trace=math-eq-01"])).toMatchObject({ ok: true, value: { trace: "math-eq-01" } });
    expect(parseEvalArgs(["--trace"]).ok).toBe(false);
    expect(parseEvalArgs(["--trace", "--set", "all"]).ok).toBe(false);
  });
});

describe("cache and sweep flags", () => {
  it("defaults off and parses --sweep and --no-cache", () => {
    expect(parseEvalArgs([])).toMatchObject({ ok: true, value: { sweep: false, noCache: false } });
    expect(parseEvalArgs(["--sweep", "--no-cache", "--set", "all"])).toMatchObject({ ok: true, value: { sweep: true, noCache: true, set: "all" } });
  });
});
