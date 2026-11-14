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

  const econGraph = { id: "sig_3", subject: "econ", visualType: "graph" } as const;
  const followUp = (latestText: string, recentSignals: ClassifierInput["recentSignals"]) =>
    classifyByRules(input(latestText, { windowText: `here is the demand curve. ${latestText}`, recentSignals }));

  it("highlights a spoken formula as one phrase, not operator fragments", () => {
    const text =
      "The quadratic formula says X equals negative B plus or minus the square root of B squared minus 4AC over 2A.";
    const out = classifyByRules(input(text));
    expect(out.visualType).toBe("formula");
    expect(out.keywords[0]).toBe(
      "X equals negative B plus or minus the square root of B squared minus 4AC over 2A",
    );
    // The formula's name is kept; operator words inside the expression aren't repeated.
    expect(out.keywords).toContain("quadratic");
    expect(out.keywords).not.toContain("plus");
  });

  it("keeps a comma inside the expression and stops at the sentence end", () => {
    const out = classifyByRules(input("so x equals four a c, all over two a. Any questions?"));
    expect(out.keywords[0]).toBe("x equals four a c, all over two a");
  });

  it("caps the expression span at 200 characters", () => {
    const out = classifyByRules(input(`x equals ${"one plus ".repeat(40)}two`));
    expect(out.keywords[0]?.length).toBeLessThanOrEqual(200);
    expect(out.keywords[0]?.startsWith("x equals")).toBe(true);
  });

  it("treats several dates in one chunk as a confident timeline, one date as weak", () => {
    const several = classifyByRules(input("the wall went up in 1961 and Kennedy spoke there in 1963"));
    expect(several).toMatchObject({ shouldVisualize: true, visualType: "timeline" });
    expect(several.confidence).toBeGreaterThanOrEqual(0.6);
    const bc = classifyByRules(input("the Republic lasted from 509 BC until 27 BC"));
    expect(bc).toMatchObject({ visualType: "timeline" });
    expect(bc.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it("detects a dynamic follow-up and inherits what it modifies", () => {
    expect(followUp("now shift it right", [econGraph])).toMatchObject({
      modeHint: "dynamic",
      followsSignalId: "sig_3",
      subject: "econ",
      visualType: "graph",
      keywords: ["now shift"],
    });
  });

  it.each(["what happens if the price goes up", "increase the price", "move it to the left", "now shift everything up"])(
    "treats %j as change language",
    (text) => {
      expect(followUp(text, [econGraph])).toMatchObject({ modeHint: "dynamic", followsSignalId: "sig_3" });
    },
  );

  it("follows the most recent prior signal in the same subject", () => {
    const out = followUp("now shift it right", [
      { id: "sig_1", subject: "econ", visualType: "graph" },
      { id: "sig_2", subject: "math", visualType: "formula" },
    ]);
    expect(out).toMatchObject({ modeHint: "dynamic", followsSignalId: "sig_1", subject: "econ" });
  });

  it("is not dynamic when the only prior signal is in another subject", () => {
    expect(followUp("now shift it right", [{ id: "sig_2", subject: "math", visualType: "formula" }]).modeHint).toBe("static");
  });

  it("is not dynamic without change language", () => {
    expect(followUp("the demand curve slopes downward", [econGraph]).modeHint).toBe("static");
  });

  it("needs something already shown to be dynamic", () => {
    expect(followUp("now shift it right", []).modeHint).toBe("static");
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
