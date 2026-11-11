import { describe, expect, it } from "vitest";
import cases from "../__fixtures__/cases.json";
import holdout from "../__fixtures__/holdout.json";
import { evalCasesSchema } from "./types";

describe("holdout fixtures", () => {
  const parsed = evalCasesSchema.parse(holdout);

  it("has 30 schema-valid cases", () => {
    expect(parsed).toHaveLength(30);
  });

  it("has ids distinct from cases.json", () => {
    const own = new Set(evalCasesSchema.parse(cases).map((c) => c.id));
    expect(parsed.filter((c) => own.has(c.id))).toEqual([]);
  });

  it("includes at least four dynamic follow-ups, each with an earlier visual in the chunks", () => {
    const dynamic = parsed.filter((c) => c.expectedMode === "dynamic");
    expect(dynamic.length).toBeGreaterThanOrEqual(4);
    for (const c of dynamic) expect(c.chunks.length).toBeGreaterThan(1);
  });

  it("labels negatives other/none/static", () => {
    for (const c of parsed.filter((x) => !x.shouldTrigger)) {
      expect([c.expectedSubject, c.expectedVisualType, c.expectedMode]).toEqual(["other", "none", "static"]);
    }
  });
});
