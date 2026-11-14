import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { GripVertical, MoveHorizontal } from "lucide-react";
import { LIMITS } from "../displaySettings";

interface BoardSplitterProps {
  /** The chalkboard's share of the desk width, %. */
  value: number;
  onChange: (value: number) => void;
  /** The grid the splitter sits in, used to turn pointer position into a share. */
  containerRef: RefObject<HTMLElement | null>;
}

const { min, max, step } = LIMITS.boardShare;
const DEFAULT_SHARE = 60;
const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)));

/**
 * The handle between the chalkboard and the transcript on wide screens. Drag it,
 * or focus it and use the arrow keys (Home/End for the limits, Enter to reset).
 */
export function BoardSplitter({ value, onChange, containerRef }: BoardSplitterProps) {
  const dragging = useRef(false);

  function shareAt(clientX: number) {
    const el = containerRef.current;
    if (!el) return value;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const left = rect.left + parseFloat(style.paddingLeft);
    const width = rect.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return clamp(((clientX - left) / width) * 100);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const next =
      e.key === "ArrowLeft" ? value - step
      : e.key === "ArrowRight" ? value + step
      : e.key === "Home" ? min
      : e.key === "End" ? max
      : e.key === "Enter" ? DEFAULT_SHARE
      : null;
    if (next === null) return;
    e.preventDefault();
    onChange(clamp(next));
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (dragging.current) onChange(shareAt(e.clientX));
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    dragging.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize chalkboard"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      title="Drag to resize the chalkboard"
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={() => onChange(DEFAULT_SHARE)}
      className="group relative hidden cursor-col-resize touch-none justify-center lg:flex"
    >
      {/* A rule down the full height shows where the split is... */}
      <span
        aria-hidden="true"
        className="absolute inset-y-2 w-px bg-input transition-colors group-hover:bg-ring group-focus-visible:bg-ring group-active:bg-ring"
      />
      {/* ...and a grip with arrows says it can be dragged either way. */}
      <span
        aria-hidden="true"
        className="relative top-1/2 flex h-20 w-7 -translate-y-1/2 flex-col items-center justify-center gap-2 rounded-full border-2 border-ring bg-card text-ring shadow-paper transition-colors group-hover:border-ring group-hover:bg-accent group-hover:text-foreground group-focus-visible:border-ring group-focus-visible:bg-accent group-active:border-ring group-active:bg-accent"
      >
        <MoveHorizontal className="size-3.5" strokeWidth={2.5} />
        <GripVertical className="size-4" />
      </span>
      {/* A label appears on hover or focus, so the handle explains itself. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[calc(50%+3.25rem)] z-10 rounded-md bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-background opacity-0 shadow-paper transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        Drag to resize
      </span>
    </div>
  );
}
