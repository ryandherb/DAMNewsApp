import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

interface PopoverProps {
  /** The trigger's contents (icon and text). */
  trigger: ReactNode;
  /** Accessible name for the trigger when its text is hidden on small screens. */
  label: string;
  triggerClassName?: string;
  panelClassName?: string;
  align?: "start" | "end";
  children: (close: () => void) => ReactNode;
}

/**
 * A disclosure button with a floating panel. Escape or a click outside closes it
 * and returns focus to the trigger. Not modal: the page stays usable behind it.
 */
export function Popover({
  trigger,
  label,
  triggerClassName,
  panelClassName,
  align = "end",
  children,
}: PopoverProps) {
  const [open, setOpen] = useState(false);
  // On phones the panel spans the screen width just below its trigger.
  const [phoneTop, setPhoneTop] = useState(0);
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <Button
        ref={triggerRef}
        variant="ghost"
        size="sm"
        className={triggerClassName}
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          const rect = triggerRef.current?.getBoundingClientRect();
          if (rect) setPhoneTop(rect.bottom + 8);
          setOpen((o) => !o);
        }}
      >
        {trigger}
      </Button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={label}
          style={{ "--phone-top": `${phoneTop}px` } as CSSProperties}
          className={cn(
            "absolute top-[calc(100%+0.5rem)] z-30 max-h-[calc(100svh-6rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border bg-card p-4 text-card-foreground shadow-paper",
            "max-sm:fixed max-sm:inset-x-4 max-sm:top-(--phone-top) max-sm:w-auto",
            align === "end" ? "right-0" : "left-0",
            panelClassName,
          )}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
