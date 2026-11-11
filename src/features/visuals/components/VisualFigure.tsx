import { KatexEquation } from "./KatexEquation";
import type { PrototypeVisual, VisualKind } from "../visualsState";

const KIND_LABELS: Record<VisualKind, string> = {
  graph: "Graph",
  equation: "Equation",
  table: "Table",
  flowchart: "Flowchart",
  timeline: "Timeline",
  conceptMap: "Concept map",
  termCard: "Term",
};

export function kindLabel(kind: VisualKind): string {
  return KIND_LABELS[kind];
}

// Skeleton glyphs only: real renderers (SVG graph, etc.) replace these.
function Skeleton({ kind }: { kind: VisualKind }) {
  switch (kind) {
    case "graph":
      return (
        <>
          <line x1="20" y1="100" x2="190" y2="100" />
          <line x1="30" y1="10" x2="30" y2="110" />
          <path d="M40 20 Q110 160 180 20" fill="none" />
        </>
      );
    case "equation":
      return (
        <text x="30" y="75" fontSize="40" fill="currentColor" stroke="none">
          f(x) = …
        </text>
      );
    case "table":
      return (
        <>
          <rect x="30" y="20" width="150" height="80" fill="none" />
          <line x1="30" y1="46" x2="180" y2="46" />
          <line x1="80" y1="20" x2="80" y2="100" />
          <line x1="130" y1="20" x2="130" y2="100" />
        </>
      );
    case "flowchart":
      return (
        <>
          <rect x="20" y="45" width="40" height="30" fill="none" />
          <rect x="85" y="45" width="40" height="30" fill="none" />
          <rect x="150" y="45" width="40" height="30" fill="none" />
          <line x1="60" y1="60" x2="85" y2="60" />
          <line x1="125" y1="60" x2="150" y2="60" />
        </>
      );
    case "timeline":
      return (
        <>
          <line x1="20" y1="60" x2="190" y2="60" />
          <circle cx="45" cy="60" r="6" fill="none" />
          <circle cx="105" cy="60" r="6" fill="none" />
          <circle cx="165" cy="60" r="6" fill="none" />
        </>
      );
    case "conceptMap":
      return (
        <>
          <circle cx="105" cy="60" r="16" fill="none" />
          <circle cx="40" cy="25" r="10" fill="none" />
          <circle cx="170" cy="30" r="10" fill="none" />
          <circle cx="110" cy="105" r="10" fill="none" />
          <line x1="49" y1="31" x2="92" y2="52" />
          <line x1="160" y1="34" x2="119" y2="52" />
          <line x1="107" y1="76" x2="109" y2="95" />
        </>
      );
    case "termCard":
      return (
        <>
          <rect x="35" y="20" width="140" height="80" fill="none" />
          <line x1="50" y1="42" x2="120" y2="42" />
          <line x1="50" y1="62" x2="160" y2="62" />
          <line x1="50" y1="80" x2="140" y2="80" />
        </>
      );
    default:
      return assertNever(kind);
  }
}

function assertNever(x: never): never {
  throw new Error(`Unhandled visual kind: ${String(x)}`);
}

interface VisualFigureProps {
  visual: PrototypeVisual;
  /** 1-based position in this lecture's history, shown like a lab-notebook figure number. */
  number: number;
}

export function VisualFigure({ visual, number }: VisualFigureProps) {
  return (
    <figure className="visual-figure">
      {/* Caption first: the title and text description lead, the drawing supports them. */}
      <figcaption>
        <strong className="visual-title">
          <span className="fig-number">Fig. {number}</span>{" "}
          <span className="visual-kind">{kindLabel(visual.kind)}: </span>
          {visual.title}
        </strong>
        <span className="visual-description">{visual.description}</span>
      </figcaption>
      {visual.kind === "equation" && visual.latex !== undefined ? (
        <KatexEquation latex={visual.latex} />
      ) : (
        <svg
          className="visual-skeleton"
          viewBox="0 0 210 120"
          aria-hidden="true"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        >
          <Skeleton kind={visual.kind} />
        </svg>
      )}
    </figure>
  );
}
