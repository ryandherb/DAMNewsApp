import type { PrototypeVisual } from "./visualsState";

// Stand-ins so the layout can be reviewed before the extraction pipeline exists.
// They cover several fields to show the stage isn't math-specific.
export const sampleVisuals: PrototypeVisual[] = [
  {
    id: "sample-graph",
    kind: "graph",
    title: "Parabola",
    description: "Parabola opening upward, vertex at (2, −1), crossing the x-axis at 1 and 3.",
    confidence: 0.92,
  },
  {
    id: "sample-equation",
    kind: "equation",
    title: "Quadratic formula",
    description: "x equals negative b, plus or minus the square root of b squared minus 4ac, all over 2a.",
    confidence: 0.88,
    latex: String.raw`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`,
  },
  {
    id: "sample-timeline",
    kind: "timeline",
    title: "Causes of World War I",
    description: "Timeline: 1914 assassination of Archduke Franz Ferdinand, then July ultimatum, then declarations of war.",
    confidence: 0.81,
  },
  {
    id: "sample-flowchart",
    kind: "flowchart",
    title: "Mitosis stages",
    description: "Flowchart: prophase to metaphase to anaphase to telophase.",
    confidence: 0.84,
  },
  {
    id: "sample-term",
    kind: "termCard",
    title: "Opportunity cost",
    description: "Term: the value of the next-best alternative given up when making a choice.",
    confidence: 0.9,
  },
];
