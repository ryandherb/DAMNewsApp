import { describe, expect, it } from "vitest";
import { parseEvalArgs } from "./args";

describe("parseEvalArgs", () => {
  it("defaults to the cases set and the rules classifier", () => {
    expect(parseEvalArgs([])).toEqual({ ok: true, value: { set: "cases", classifier: "rules" } });
  });

  it("accepts --flag=value and --flag value", () => {
    expect(parseEvalArgs(["--classifier=mock", "--set", "holdout"])).toEqual({
      ok: true,
      value: { set: "holdout", classifier: "mock" },
    });
    expect(parseEvalArgs(["--set=all", "--classifier", "rules"])).toEqual({ ok: true, value: { set: "all", classifier: "rules" } });
  });

  it("rejects unknown values, missing values and unknown flags", () => {
    expect(parseEvalArgs(["--set=nope"]).ok).toBe(false);
    expect(parseEvalArgs(["--classifier=llm"]).ok).toBe(false);
    expect(parseEvalArgs(["--set"]).ok).toBe(false);
    expect(parseEvalArgs(["--bogus"]).ok).toBe(false);
  });
});
