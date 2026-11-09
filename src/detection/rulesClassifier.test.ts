import { describe, expect, it } from "vitest";
import cases from "./__fixtures__/cases.json";
import { classifierOutputSchema, type ClassifierInput } from "./classifier";
import { classifyByRules, createRulesClassifier } from "./rulesClassifier";
import { evalCasesSchema } from "./eval/types";

const input = (latestText: string, extra: Partial<ClassifierInput> = {}): ClassifierInput => ({
  windowText: latestText,
  latestText,
  reasons: [],
  recentSignals: [],
  ...extra,
});

describe("classifyByRules", () => {
  it("classifies a graph, a formula and a timeline", () => {
    expect(classifyByRules(input("the demand curve shifts to the right"))).toMatchObject({
      subject: "econ",
      visualType: "graph",
      modeHint: "static",
    });
    expect(classifyByRules(input("the derivative of x cubed is three x squared"))).toMatchObject({
      subject: "math",
      visualType: "formula",
    });
    expect(classifyByRules(input("the war began in 1914 and the armistice came in 1918"))).toMatchObject({
      subject: "history",
      visualType: "timeline",
    });
  });

  it("separates slope in math from slope in econ", () => {
    expect(classifyByRules(input("the slope of the demand curve is negative")).subject).toBe("econ");
    expect(classifyByRules(input("the slope of a line is rise over run")).subject).toBe("math");
  });

  it("returns no visual for chatter and for a single year", () => {
    expect(classifyByRules(input("good morning everyone")).shouldVisualize).toBe(false);
    expect(classifyByRules(input("homework is due in 2026")).shouldVisualize).toBe(false);
  });

  it("detects a dynamic follow-up and inherits what it modifies", () => {
    const out = classifyByRules(input("now shift it right", { recentSignals: [{ id: "sig_3", subject: "econ", visualType: "graph" }] }));
    expect(out).toMatchObject({ modeHint: "dynamic", followsSignalId: "sig_3", subject: "econ", visualType: "graph", keywords: ["shift"] });
  });

  it("needs something already shown to be dynamic", () => {
    expect(classifyByRules(input("now shift it right")).modeHint).toBe("static");
  });

  it("always produces schema-valid output and is deterministic", async () => {
    const fixtures = evalCasesSchema.parse(cases);
    const classifier = createRulesClassifier();
    for (const c of fixtures) {
      const text = c.chunks.join(" ");
      const result = await classifier.classify(input(text), new AbortController().signal);
      expect(result.ok).toBe(true);
      if (result.ok) expect(classifierOutputSchema.safeParse(result.value).success).toBe(true);
      expect(classifyByRules(input(text))).toEqual(classifyByRules(input(text)));
    }
  });
});
