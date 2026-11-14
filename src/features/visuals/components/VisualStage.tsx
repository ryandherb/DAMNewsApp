import { useEffect, useRef, type Dispatch, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsDown,
  Download,
  Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { VisualFigure, kindLabel } from "./VisualFigure";
import { sampleVisuals } from "../sampleVisuals";
import {
  isFollowingLatest,
  selectCurrent,
  selectHistory,
  selectPinned,
  type PrototypeVisual,
  type VisualsAction,
  type VisualsState,
} from "../visualsState";

function fileName(visual: PrototypeVisual, number: number) {
  const slug = visual.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `fig-${number}-${slug || visual.kind}.txt`;
}

function saveVisual(visual: PrototypeVisual, number: number) {
  const text = `Fig. ${number}. ${kindLabel(visual.kind)}: ${visual.title}\n${visual.description}\n`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName(visual, number);
  link.click();
  URL.revokeObjectURL(url);
}

// Buttons drawn on the board: no fill, dim chalk, yellow chalk when pressed.
const boardButton =
  "bg-transparent shadow-none text-chalk-dim hover:bg-white/8 hover:text-chalk aria-pressed:bg-white/10 aria-pressed:text-chalk-yellow";

/** Visible label that becomes screen-reader-only on phones, where the toolbar goes icon-only. */
function Label({ children }: { children: ReactNode }) {
  return <span className="max-sm:sr-only">{children}</span>;
}

/** A stick of chalk, drawn for the empty board (no stock icon fits). */
function ChalkStick() {
  return (
    <svg
      viewBox="0 0 48 24"
      className="h-6 w-12 text-chalk-yellow"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 16 L34 6 L40 11 L12 21 Z" fill="currentColor" fillOpacity="0.25" />
      <path d="M34 6 L40 11" />
      <path d="M3 22 q6 -1 9 -1" strokeWidth="1.5" opacity="0.7" />
    </svg>
  );
}

/** An index card: a heavier blue rule under the heading, like the real thing (red stays reserved for "live"). */
function IndexCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="border-b-2 border-b-card-rule py-2.5">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {children}
    </Card>
  );
}

/** A plain card for developer panels (detection signals), styled to sit with the index cards. */
function DebugCard({ children }: { children: ReactNode }) {
  return (
    <Card className="shrink-0 p-4 text-sm [&_h2]:mt-0 [&_h2]:text-base [&_h2]:font-bold">{children}</Card>
  );
}

function Chalkboard({ children }: { children: ReactNode }) {
  return (
    <div className="chalkboard relative flex min-h-[20rem] min-w-0 flex-1 flex-col">
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="chalk-rough">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" />
        </filter>
      </svg>
      {children}
      <span className="chalk-ledge" aria-hidden="true" />
    </div>
  );
}

interface Props {
  state: VisualsState;
  dispatch: Dispatch<VisualsAction>;
  /** Extra panel shown under Figures and Favorites, e.g. the detection debug list. */
  aside?: ReactNode;
}

export function VisualStage({ state, dispatch, aside }: Props) {
  const current = selectCurrent(state);
  const history = selectHistory(state);
  const pinned = selectPinned(state);
  const sectionRef = useRef<HTMLElement>(null);
  const currentId = current?.id;

  // Below xl the cards sit under the board in one scrolling column. Choosing a
  // figure from them brings the board back into view so the change is seen.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || el.scrollTop === 0) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    el.scrollTo?.({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }, [currentId]);

  if (!current) {
    return (
      <section aria-label="Visuals" className="flex min-h-0 flex-col gap-4 overflow-y-auto">
        <Chalkboard>
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <ChalkStick />
            <h2 className="font-chalk text-[calc(1.75rem*var(--board-scale))] leading-tight font-semibold">
              No visuals yet
            </h2>
            {/* Prototype aid: removed once the extraction pipeline feeds this state. */}
            <Button
              variant="outline"
              className="mt-2 border-white/25 bg-transparent text-chalk shadow-none hover:bg-white/10 hover:text-chalk"
              onClick={() => sampleVisuals.forEach((visual) => dispatch({ type: "upsert", visual }))}
            >
              Load sample visuals
            </Button>
          </div>
        </Chalkboard>
        {aside && <DebugCard>{aside}</DebugCard>}
      </section>
    );
  }

  const index = history.findIndex((v) => v.id === current.id);
  const number = index + 1;
  const isPinned = state.pinned.includes(current.id);
  const following = isFollowingLatest(state);

  return (
    <section
      ref={sectionRef}
      aria-label="Visuals"
      className="flex min-h-0 flex-col gap-4 overflow-y-auto pb-3 *:shrink-0 lg:grid lg:grid-rows-[minmax(20rem,1fr)_auto] xl:grid-cols-[1fr_16rem] xl:grid-rows-1 xl:overflow-visible xl:pb-0"
    >
      <Chalkboard>
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2"
          role="group"
          aria-label="Visual controls"
        >
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className={boardButton}
              disabled={index <= 0}
              onClick={() => dispatch({ type: "step", delta: -1 })}
            >
              <ChevronLeft aria-hidden="true" />
              <Label>Previous</Label>
            </Button>
            <p role="status" className="m-0 px-1 font-mono text-xs font-medium text-chalk-dim">
              {number} of {history.length}
              {following && " (live)"}
            </p>
            <Button
              variant="ghost"
              size="sm"
              className={boardButton}
              disabled={index >= history.length - 1}
              onClick={() => dispatch({ type: "step", delta: 1 })}
            >
              <Label>Next</Label>
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <div className="flex items-center gap-1">
            {!following && (
              <Button
                variant="ghost"
                size="sm"
                className={boardButton}
                onClick={() => dispatch({ type: "follow-latest" })}
              >
                <ChevronsDown aria-hidden="true" />
                <Label>Jump to latest</Label>
              </Button>
            )}
            {/* A star that fills when the figure is a favorite. The name stays "Favorite";
                aria-pressed carries the on/off state. */}
            <Button
              variant="ghost"
              size="sm"
              className={boardButton}
              aria-pressed={isPinned}
              aria-label="Favorite"
              title={isPinned ? "Remove from favorites" : "Add to favorites"}
              onClick={() => dispatch({ type: "toggle-pin", id: current.id })}
            >
              <Star className={cn(isPinned && "fill-current")} aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={boardButton}
              onClick={() => saveVisual(current, number)}
            >
              <Download aria-hidden="true" />
              <Label>Save text</Label>
            </Button>
          </div>
        </div>

        {/* Below lg the board grows to fit its figure (the section scrolls instead);
            from lg it fills its cell and centers the figure vertically. */}
        <div className="@container flex flex-col rounded-b-[0.3rem] pb-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {/* key replays the arrival motion when the shown visual changes */}
          <VisualFigure key={current.id} visual={current} number={number} />
        </div>
      </Chalkboard>

      <div className="flex min-w-0 flex-col gap-4 sm:grid sm:grid-cols-2 xl:flex xl:min-h-0 xl:overflow-y-auto">
        <IndexCard title="Figures">
          <nav aria-label="Figures in this class">
            <ol className="m-0 flex list-none flex-col gap-0.5 p-1.5">
              {history.map((visual, i) => {
                const isCurrent = visual.id === current.id;
                return (
                  <li key={visual.id}>
                    <button
                      type="button"
                      aria-current={isCurrent ? "true" : undefined}
                      onClick={() => dispatch({ type: "select", id: visual.id })}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-accent",
                        isCurrent && "bg-accent font-semibold",
                      )}
                    >
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        Fig.&nbsp;{i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {kindLabel(visual.kind)}: {visual.title}
                      </span>
                      {/* A shape cue for the current item, not just the fill. */}
                      {isCurrent && (
                        <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        </IndexCard>

        <IndexCard title="Favorites">
          <nav aria-label="Favorite figures">
            {pinned.length === 0 ? (
              <p className="m-0 px-4 py-3 text-sm text-muted-foreground">
                No favorites yet.
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-1.5">
                {pinned.map((visual) => (
                  <li key={visual.id}>
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "select", id: visual.id })}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-accent"
                    >
                      <Star className="size-3.5 shrink-0 fill-current text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">
                        {kindLabel(visual.kind)}: {visual.title}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </nav>
        </IndexCard>
        {aside && <DebugCard>{aside}</DebugCard>}
      </div>
    </section>
  );
}
