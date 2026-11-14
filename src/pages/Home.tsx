import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import {
  ALargeSmall,
  ChevronsDown,
  Eraser,
  Highlighter,
  Mic,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Sun,
  TriangleAlert,
} from "lucide-react";
import { useSpeechRecognition } from "@/features/speech/useSpeechRecognition";
import { TranscriptText } from "@/features/highlights/components/HighlightedText";
import { VisualStage } from "@/features/visuals/components/VisualStage";
import { emptyVisuals, visualsReducer } from "@/features/visuals/visualsState";
import { useTheme } from "@/features/theme/useTheme";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

const HIGHLIGHTS_KEY = "transcript-highlights";
const TEXT_SIZE_KEY = "transcript-text-size";
const DEFAULT_TEXT_SIZE = 200;
const MIN_TEXT_SIZE = 100;
const MAX_TEXT_SIZE = 400;
const TEXT_SIZE_STEP = 25;
const BOTTOM_THRESHOLD_PX = 40;
const UNDO_CLEAR_MS = 10_000;

function loadTextSize() {
  try {
    const saved = Number(localStorage.getItem(TEXT_SIZE_KEY));
    return saved >= MIN_TEXT_SIZE && saved <= MAX_TEXT_SIZE ? saved : DEFAULT_TEXT_SIZE;
  } catch {
    return DEFAULT_TEXT_SIZE;
  }
}

function loadHighlights() {
  try {
    return localStorage.getItem(HIGHLIGHTS_KEY) !== "off";
  } catch {
    return true;
  }
}

function Brand({ children }: { children?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm">
        <Mic className="size-4" aria-hidden="true" />
      </span>
      <h1 className="m-0 truncate font-serif text-[1.5625rem] leading-none font-[620] tracking-[-0.025em] max-sm:sr-only">
        Lecture Transcription
      </h1>
      {children}
    </div>
  );
}

function TopBar({ children }: { children: ReactNode }) {
  return (
    <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b bg-card/70 px-4 backdrop-blur">
      {children}
    </header>
  );
}

export function Home() {
  const {
    supported,
    status,
    error,
    segments,
    interim,
    start,
    stop,
    clear,
    canUndoClear,
    undoClear,
    dismissUndoClear,
  } = useSpeechRecognition();
  const [visuals, dispatchVisuals] = useReducer(visualsReducer, emptyVisuals);
  const [textSize, setTextSize] = useState(loadTextSize);
  const [highlights, setHighlights] = useState(loadHighlights);
  const { theme, toggle: toggleTheme } = useTheme();
  // Display options fold behind one button on narrow screens; always shown on wide ones.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsButtonRef = useRef<HTMLButtonElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  // Ref for the scroll handler's hot path; state so the "Jump to newest" button renders.
  const followLatest = useRef(true);
  const [following, setFollowing] = useState(true);

  useEffect(() => {
    try {
      localStorage.setItem(TEXT_SIZE_KEY, String(textSize));
    } catch {
      // Private browsing can block storage; the size just won't persist.
    }
  }, [textSize]);

  useEffect(() => {
    try {
      localStorage.setItem(HIGHLIGHTS_KEY, highlights ? "on" : "off");
    } catch {
      // Same as text size: the choice just won't persist.
    }
  }, [highlights]);

  useEffect(() => {
    const el = transcriptRef.current;
    if (el && followLatest.current) el.scrollTop = el.scrollHeight;
  }, [segments, interim, textSize]);

  // A resize or rotation reflows the text; stay pinned to the newest line through it.
  useEffect(() => {
    const el = transcriptRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (followLatest.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [supported]);

  useEffect(() => {
    if (!canUndoClear) return;
    const timer = setTimeout(dismissUndoClear, UNDO_CLEAR_MS);
    return () => clearTimeout(timer);
  }, [canUndoClear, dismissUndoClear]);

  function handleScroll() {
    const el = transcriptRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD_PX;
    followLatest.current = atBottom;
    setFollowing(atBottom);
  }

  function jumpToNewest() {
    const el = transcriptRef.current;
    if (!el) return;
    followLatest.current = true;
    setFollowing(true);
    el.scrollTop = el.scrollHeight;
  }

  if (!supported) {
    return (
      <div className="modern flex h-svh flex-col">
        <TopBar>
          <Brand />
        </TopBar>
        <main className="p-4">
          <p
            role="alert"
            className="m-0 flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            This browser doesn't support live speech recognition. Please open this page in Chrome
            or Edge.
          </p>
        </main>
      </div>
    );
  }

  const listening = status === "listening";
  const empty = segments.length === 0 && !interim;
  const lastIndex = segments.length - 1;

  return (
    <div className="modern flex h-svh flex-col">
      <TopBar>
        <Brand>
          <p
            role="status"
            className={cn(
              "m-0 inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
              listening
                ? "border-live/30 bg-live/10 text-live-foreground"
                : "text-muted-foreground",
            )}
          >
            {listening ? (
              <span className="relative flex size-2" aria-hidden="true">
                <span className="absolute inline-flex size-full rounded-full bg-live opacity-75 motion-safe:animate-ping" />
                <span className="relative inline-flex size-2 rounded-full bg-live" />
              </span>
            ) : error ? (
              <TriangleAlert className="size-3 text-destructive" aria-hidden="true" />
            ) : (
              <span className="size-2 rounded-full border-[1.5px] border-current" aria-hidden="true" />
            )}
            {listening ? "Listening" : "Stopped"}
          </p>
        </Brand>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            ref={optionsButtonRef}
            variant="ghost"
            size="sm"
            className="xl:hidden"
            aria-expanded={optionsOpen}
            aria-controls="display-options"
            onClick={() => setOptionsOpen((open) => !open)}
          >
            <SlidersHorizontal aria-hidden="true" />
            <span className="max-sm:sr-only">Display</span>
          </Button>
          <div
            id="display-options"
            onKeyDown={(e) => {
              if (e.key === "Escape" && optionsOpen) {
                setOptionsOpen(false);
                optionsButtonRef.current?.focus();
              }
            }}
            className={cn(
              "items-center gap-1 xl:flex",
              optionsOpen
                ? "max-xl:absolute max-xl:inset-x-0 max-xl:top-16 max-xl:flex max-xl:flex-wrap max-xl:border-b max-xl:bg-card max-xl:p-3 max-xl:shadow-paper"
                : "hidden",
            )}
          >
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={highlights}
              onClick={() => setHighlights((on) => !on)}
            >
              <Highlighter aria-hidden="true" />
              Highlight key phrases
            </Button>
            <div role="group" aria-label="Text size" className="flex h-8 items-center rounded-md border">
              <Button
                variant="ghost"
                size="sm"
                className="h-full rounded-r-none px-2.5"
                aria-label="Smaller text"
                disabled={textSize <= MIN_TEXT_SIZE}
                onClick={() => setTextSize((s) => s - TEXT_SIZE_STEP)}
              >
                A−
              </Button>
              <span className="flex h-full items-center gap-1 border-x px-2 font-mono text-xs font-medium tabular-nums">
                <ALargeSmall className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {textSize}%
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-full rounded-l-none px-2.5"
                aria-label="Larger text"
                disabled={textSize >= MAX_TEXT_SIZE}
                onClick={() => setTextSize((s) => s + TEXT_SIZE_STEP)}
              >
                A+
              </Button>
            </div>
            <Button variant="ghost" size="sm" aria-pressed={theme === "dark"} onClick={toggleTheme}>
              {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
              Dark mode
            </Button>
            <Button variant="ghost" size="sm" onClick={clear} disabled={empty}>
              <Eraser aria-hidden="true" />
              Clear
            </Button>
          </div>
          <Separator orientation="vertical" className="mx-1 h-5 max-xl:hidden" />
          {listening ? (
            <Button variant="destructive" onClick={stop}>
              <Square className="fill-current" aria-hidden="true" />
              Stop listening
            </Button>
          ) : (
            <Button onClick={start}>
              <Mic aria-hidden="true" />
              Start listening
            </Button>
          )}
        </div>
      </TopBar>

      {error && (
        <div className="px-4 pt-4">
          <div
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm"
          >
            <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
            <p className="m-0 min-w-0 flex-1 basis-60">{error}</p>
            <Button variant="outline" size="sm" onClick={start}>
              <RotateCcw aria-hidden="true" />
              Try again
            </Button>
          </div>
        </div>
      )}

      <main className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_45svh] gap-4 p-4 lg:grid-cols-[1.5fr_minmax(22rem,1fr)] lg:grid-rows-1 xl:grid-cols-[1.8fr_minmax(22rem,1fr)]">
        <VisualStage state={visuals} dispatch={dispatchVisuals} />

        <Card className="relative min-h-0 overflow-hidden shadow-paper">
          <CardHeader>
            <CardTitle>Transcript</CardTitle>
            {highlights && (
              <p className="m-0 flex items-center gap-1.5 text-xs">
                <mark className="hl hl-term">Term</mark>
                <mark className="hl hl-formula">Formula</mark>
              </p>
            )}
          </CardHeader>
          <div
            ref={transcriptRef}
            className="paper-lines min-h-0 flex-1 overflow-y-auto px-6 pt-[0.6em] pb-[1.75em] font-serif font-[450] focus-visible:outline-offset-[-3px]"
            style={{ fontSize: `${textSize}%` }}
            aria-label="Transcript"
            role="region"
            tabIndex={0}
            onScroll={handleScroll}
          >
            {empty && (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center font-sans text-sm leading-normal text-muted-foreground">
                <Mic className="size-6 opacity-60" aria-hidden="true" />
                <p className="m-0 max-w-xs">
                  {listening
                    ? "Waiting for speech…"
                    : error
                      ? "Listening is off. Fix the problem above, then choose Try again."
                      : "Press Start listening when the lecture begins."}
                </p>
              </div>
            )}
            {/* Only final text is announced; interim words get revised constantly. */}
            <div role="log" aria-live="polite" aria-relevant="additions">
              {segments.map((segment, i) => (
                <p
                  key={segment.id}
                  className={cn(
                    "m-0 max-w-[60ch]",
                    // The newest line is full ink and heavier, so it stands out at a glance.
                    i === lastIndex && !interim
                      ? "font-[560] text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  <TranscriptText text={segment.text} enabled={highlights} />
                </p>
              ))}
            </div>
            {interim && (
              <p className="interim m-0 max-w-[60ch] text-foreground/80 italic" aria-hidden="true">
                <TranscriptText text={interim} enabled={highlights} interim />
              </p>
            )}
          </div>
          {!following && !empty && (
            <Button
              variant="outline"
              size="sm"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-card shadow-paper"
              onClick={jumpToNewest}
            >
              <ChevronsDown aria-hidden="true" />
              Jump to newest
            </Button>
          )}
          {/* Always mounted, so screen readers hear the change when it fills in. */}
          <p className="sr-only" aria-live="polite">
            {canUndoClear ? "Transcript cleared. Undo is available for 10 seconds." : ""}
          </p>
          {canUndoClear && (
            <div className="flex items-center justify-between gap-3 border-t bg-card px-5 py-2.5 text-sm">
              <p className="m-0">Transcript cleared.</p>
              <Button variant="outline" size="sm" onClick={undoClear}>
                Undo
              </Button>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
