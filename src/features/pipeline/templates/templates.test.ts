import { describe, expect, it } from "vitest";
import type { VisualKind } from "../../visuals/visualsState";
import { TEMPLATES, getTemplate } from "./catalog";
import { TemplateIdSchema } from "./schema";
import { validateTemplatePayload } from "./validate";

describe("template catalog", () => {
  it("has exactly one definition per template id", () => {
    expect(TEMPLATES.map((t) => t.id).sort()).toEqual([...TemplateIdSchema.options].sort());
  });

  it("maps every template onto a Front End visual kind", () => {
    for (const t of TEMPLATES) {
      const kind: VisualKind = t.visualKind;
      expect(kind).toBeTruthy();
      expect(t.modes).toContain(t.defaultMode);
      expect(t.dynamicWhen === null).toBe(!t.modes.includes("dynamic"));
    }
  });

  it("throws for an id outside the catalog (programmer error)", () => {
    expect(() => getTemplate("chem.molecule" as never)).toThrow();
  });
});

const axes = { xAxis: { label: "Quantity", min: 0, max: 10 }, yAxis: { label: "Price", min: 0, max: 10 } };

describe("validateTemplatePayload", () => {
  it("accepts a formula and rejects unsafe or unbalanced LaTeX", () => {
    expect(validateTemplatePayload("math.formula", { latex: "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}" }).ok).toBe(true);
    expect(validateTemplatePayload("math.formula", { latex: "\\href{http://x}{y}" }).ok).toBe(false);
    expect(validateTemplatePayload("math.formula", { latex: "\\frac{a}{b" }).ok).toBe(false);
    expect(validateTemplatePayload("math.formula", { latex: "\\{ a \\}" }).ok).toBe(true);
  });

  it("rejects LaTeX that KaTeX cannot parse, without echoing the source", () => {
    const bad = validateTemplatePayload("math.formula", { latex: "x = \\notacommand{secret}" });
    expect(!bad.ok && bad.error).toEqual({
      templateId: "math.formula",
      layer: "semantic",
      issues: ["latex: does not parse in KaTeX"],
    });
  });

  it("checks graph axes are ordered and finite", () => {
    const curve = { label: "f", expression: "x^2" };
    expect(validateTemplatePayload("math.graph", { ...axes, curves: [curve] }).ok).toBe(true);
    const flipped = validateTemplatePayload("math.graph", {
      ...axes,
      xAxis: { label: "x", min: 5, max: -5 },
      curves: [curve],
    });
    expect(!flipped.ok && flipped.error).toMatchObject({ layer: "semantic" });
    const infinite = validateTemplatePayload("math.graph", {
      ...axes,
      xAxis: { label: "x", min: 0, max: Infinity },
      curves: [curve],
    });
    expect(!infinite.ok && infinite.error).toMatchObject({ layer: "structural" });
  });

  it("rejects curve expressions the renderer cannot plot, without echoing them", () => {
    const unparsable = validateTemplatePayload("math.graph", {
      ...axes,
      curves: [{ label: "f", expression: "fetch(secret)" }],
    });
    expect(!unparsable.ok && unparsable.error).toEqual({
      templateId: "math.graph",
      layer: "semantic",
      issues: ["curves.0.expression: does not parse"],
    });
    const undefinedInRange = validateTemplatePayload("math.graph", {
      xAxis: { label: "x", min: -5, max: -1 },
      yAxis: { label: "y", min: 0, max: 3 },
      curves: [{ label: "f", expression: "sqrt(x)" }],
    });
    expect(!undefinedInRange.ok && undefinedInRange.error.issues).toEqual([
      "curves.0.expression: no finite values in the x-axis range",
    ]);
  });

  it("requires econ shifts to reference existing curves", () => {
    const curves = [
      { label: "D1", role: "demand", points: [{ x: 0, y: 10 }, { x: 10, y: 0 }] },
      { label: "D2", role: "demand", points: [{ x: 2, y: 10 }, { x: 10, y: 2 }] },
    ];
    expect(validateTemplatePayload("econ.graph", { ...axes, curves, shifts: [{ from: "D1", to: "D2" }] }).ok).toBe(true);
    const bad = validateTemplatePayload("econ.graph", { ...axes, curves, shifts: [{ from: "D1", to: "S9" }] });
    expect(!bad.ok && bad.error.issues).toEqual(['shifts: unknown curve "S9"']);
  });

  it("sorts timeline events and rejects duplicates", () => {
    const result = validateTemplatePayload("history.timeline", {
      events: [
        { label: "Armistice", dateLabel: "1918", sortKey: 1918 },
        { label: "Archduke assassinated", dateLabel: "June 1914", sortKey: 1914.5 },
      ],
    });
    expect(result.ok && result.value.templateId === "history.timeline" && result.value.payload.events.map((e) => e.sortKey)).toEqual([1914.5, 1918]);
    const dup = { label: "Armistice", dateLabel: "1918", sortKey: 1918 };
    expect(validateTemplatePayload("history.timeline", { events: [dup, dup] }).ok).toBe(false);
  });

  it("bounds payload size", () => {
    const events = Array.from({ length: 31 }, (_, i) => ({ label: `e${i}`, dateLabel: `${i}`, sortKey: i }));
    expect(validateTemplatePayload("history.timeline", { events }).ok).toBe(false);
    expect(validateTemplatePayload("math.formula", { latex: "x".repeat(501) }).ok).toBe(false);
  });
});
