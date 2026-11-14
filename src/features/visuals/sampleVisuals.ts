import type { PrototypeVisual } from "./visualsState";

const parabola = (x: number) => (x - 1) * (x - 3);
const parabolaPoints: [number, number][] = Array.from({ length: 41 }, (_, i) => {
  const x = -0.5 + (i * 5) / 40;
  return [x, parabola(x)];
});

// Stand-ins so the layout can be reviewed before the extraction pipeline exists.
// They cover several fields to show the stage isn't math-specific. Each drawing
// matches its description exactly; the board never shows a generic placeholder.
export const sampleVisuals: PrototypeVisual[] = [
  {
    id: "sample-graph",
    kind: "graph",
    title: "Parabola",
    description: "Parabola opening upward, vertex at (2, −1), crossing the x-axis at 1 and 3.",
    confidence: 0.92,
    sketch: {
      type: "function",
      x: [-0.5, 4.5],
      y: [-1.6, 4],
      points: parabolaPoints,
      xTicks: [1, 2, 3, 4],
      marks: [
        { x: 1, y: 0, label: "1" },
        { x: 3, y: 0, label: "3" },
        { x: 2, y: -1, label: "(2, −1)" },
      ],
    },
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
    sketch: {
      type: "timeline",
      events: [
        { when: "June 1914", what: "Archduke shot" },
        { when: "July 1914", what: "Ultimatum" },
        { when: "Aug 1914", what: "War declared" },
      ],
    },
  },
  {
    id: "sample-flowchart",
    kind: "flowchart",
    title: "Mitosis stages",
    description: "Flowchart: prophase to metaphase to anaphase to telophase.",
    confidence: 0.84,
    sketch: { type: "steps", steps: ["Prophase", "Metaphase", "Anaphase", "Telophase"] },
  },
  {
    id: "sample-term",
    kind: "termCard",
    title: "Opportunity cost",
    description: "Term: the value of the next-best alternative given up when making a choice.",
    confidence: 0.9,
  },
];
