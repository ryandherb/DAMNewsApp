import { KatexEquation } from "./KatexEquation";
import type { PrototypeVisual, Sketch, VisualKind } from "../visualsState";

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

function assertNever(x: never): never {
  throw new Error(`Unhandled sketch: ${JSON.stringify(x)}`);
}

// Drawing space shared by every sketch (the board scales it to fit).
const W = 210;
const H = 120;
const label = { fontFamily: "var(--font-hand)", stroke: "none", textAnchor: "middle" } as const;

function FunctionSketch({ sketch }: { sketch: Extract<Sketch, { type: "function" }> }) {
  const [x0, x1] = sketch.x;
  const [y0, y1] = sketch.y;
  const left = 14;
  const right = W - 8;
  const top = 6;
  const bottom = H - 6;
  const sx = (x: number) => left + ((x - x0) / (x1 - x0)) * (right - left);
  const sy = (y: number) => bottom - ((y - y0) / (y1 - y0)) * (bottom - top);
  const curve = sketch.points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`)
    .join(" ");

  return (
    <>
      <line x1={left} y1={sy(0)} x2={right} y2={sy(0)} strokeWidth="1.5" />
      <line x1={sx(0)} y1={top} x2={sx(0)} y2={bottom} strokeWidth="1.5" />
      <text x={right - 2} y={sy(0) - 4} fontSize="11" fill="var(--chalk-dim)" {...label}>
        x
      </text>
      <text x={sx(0) - 7} y={top + 8} fontSize="11" fill="var(--chalk-dim)" {...label}>
        y
      </text>
      {sketch.xTicks.map((t) => (
        <g key={t}>
          <line x1={sx(t)} y1={sy(0) - 2.5} x2={sx(t)} y2={sy(0) + 2.5} strokeWidth="1.5" />
          <text x={sx(t)} y={sy(0) + 12} fontSize="10" fill="var(--chalk-dim)" {...label}>
            {t}
          </text>
        </g>
      ))}
      <path d={curve} fill="none" />
      {sketch.marks.map((m) => (
        <g key={m.label}>
          <circle cx={sx(m.x)} cy={sy(m.y)} r="2.8" fill="var(--chalk-yellow)" stroke="none" />
          {m.y !== 0 && (
            <text x={sx(m.x)} y={sy(m.y) + 13} fontSize="11" fill="var(--chalk-yellow)" {...label}>
              {m.label}
            </text>
          )}
        </g>
      ))}
    </>
  );
}

function TimelineSketch({ sketch }: { sketch: Extract<Sketch, { type: "timeline" }> }) {
  const n = sketch.events.length;
  // Inset the first and last events so their labels never run off the board.
  const inset = 36;
  const step = (W - inset * 2) / Math.max(n - 1, 1);
  return (
    <>
      <line x1="10" y1="60" x2={W - 10} y2="60" />
      {sketch.events.map((e, i) => {
        const x = n === 1 ? W / 2 : inset + i * step;
        return (
          <g key={`${e.when}-${e.what}`}>
            <circle cx={x} cy="60" r="4" fill="var(--slate)" />
            <text x={x} y="44" fontSize="11" fill="var(--chalk-yellow)" {...label}>
              {e.when}
            </text>
            <text x={x} y="82" fontSize="11.5" fill="currentColor" {...label}>
              {e.what}
            </text>
          </g>
        );
      })}
    </>
  );
}

function StepsSketch({ sketch }: { sketch: Extract<Sketch, { type: "steps" }> }) {
  const n = sketch.steps.length;
  const gap = 13;
  const box = (W - 4 - gap * (n - 1)) / n;
  return (
    <>
      {sketch.steps.map((s, i) => {
        const x = 2 + i * (box + gap);
        return (
          <g key={s}>
            <rect x={x} y="44" width={box} height="32" rx="3" fill="none" />
            <text x={x + box / 2} y="64" fontSize="10" fill="currentColor" {...label}>
              {s}
            </text>
            {i < n - 1 && (
              <path
                d={`M${x + box + 1.5} 60 h${gap - 3} m-3 -3 l3 3 l-3 3`}
                fill="none"
                strokeWidth="1.8"
              />
            )}
          </g>
        );
      })}
    </>
  );
}

// Crop each kind to the band it draws in, so a one-row diagram doesn't
// reserve a full graph's height on the board.
const VIEW_BOX: Record<Sketch["type"], string> = {
  function: `0 0 ${W} ${H}`,
  timeline: `0 26 ${W} 66`,
  steps: `0 38 ${W} 44`,
};

function SketchBody({ sketch }: { sketch: Sketch }) {
  switch (sketch.type) {
    case "function":
      return <FunctionSketch sketch={sketch} />;
    case "timeline":
      return <TimelineSketch sketch={sketch} />;
    case "steps":
      return <StepsSketch sketch={sketch} />;
    default:
      return assertNever(sketch);
  }
}

interface VisualFigureProps {
  visual: PrototypeVisual;
  /** 1-based position in this lecture's history, shown like a lecture figure number. */
  number: number;
}

export function VisualFigure({ visual, number }: VisualFigureProps) {
  return (
    <figure className="rise m-0 my-auto flex flex-col gap-4 p-4 sm:gap-5 sm:p-6">
      {/* Caption first: the title and text description lead, the drawing supports them. */}
      <figcaption className="flex flex-col items-start gap-2.5">
        {/* The figure number sits on the title's line, like a caption, not as a label above it. */}
        <strong className="font-hand text-[clamp(1.9rem,7vw,2.4rem)] leading-none font-bold text-balance tracking-[0.01em] text-chalk">
          <span className="mr-2.5 inline-block translate-y-[-0.3em] rounded-md border border-dashed border-white/35 px-1.5 py-0.5 align-middle font-mono text-xs font-medium tracking-normal text-chalk-dim">
            Fig. {number}
          </span>
          <span className="text-chalk-yellow">{kindLabel(visual.kind)}: </span>
          {visual.title}
        </strong>
        <span className="max-w-[60ch] text-[0.95rem] leading-relaxed text-chalk-dim">
          {visual.description}
        </span>
      </figcaption>
      {visual.kind === "equation" && visual.latex !== undefined ? (
        <KatexEquation
          latex={visual.latex}
          className="katex-board chalk-stroke overflow-x-auto py-2 text-center"
        />
      ) : visual.sketch ? (
        <svg
          className="chalk-stroke mx-auto block max-h-[min(24rem,25svh)] lg:max-h-[min(26rem,40svh)] w-full max-w-2xl"
          viewBox={VIEW_BOX[visual.sketch.type]}
          aria-hidden="true"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <SketchBody sketch={visual.sketch} />
        </svg>
      ) : null}
    </figure>
  );
}
