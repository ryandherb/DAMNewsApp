import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronsDown,
  Eraser,
  Highlighter,
  Mic,
  LoaderCircle,
  RotateCcw,
  ScanSearch,
  SlidersHorizontal,
  Square,
  TriangleAlert,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useSpeechRecognition } from "@/features/speech/useSpeechRecognition";
import { TranscriptText } from "@/features/highlights/components/HighlightedText";
import { VisualStage } from "@/features/visuals/components/VisualStage";
import { emptyVisuals, visualsReducer, type VisualsAction } from "@/features/visuals/visualsState";
import { useData } from "@/features/saved/dataContext";
import { useLiveSession } from "@/features/live/useLiveSession";
import type { Connection } from "@/features/live/liveConnection";
import { DetectionLegend, DetectionSignals, DetectionText, useDetection } from "@/detection";
import { useDisplaySettings } from "@/features/display/useDisplaySettings";
import { DisplayPanel } from "@/features/display/components/DisplayPanel";
import { BoardSplitter } from "@/features/display/components/BoardSplitter";
import { useClasses } from "@/features/classes/useClasses";
import { SUBJECTS } from "@/features/classes/classes";
import { Link, Navigate, useParams } from "react-router-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Popover } from "@/components/ui/popover";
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

/** Back to the dashboard, then the class this lecture belongs to. */
function Brand({ title, meta, children }: { title: string; meta?: string; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Link
        to="/dashboard"
        className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 shrink-0" })}
      >
        <ChevronLeft aria-hidden="true" />
        <span className="max-sm:sr-only">Classes</span>
      </Link>
      <div className="flex min-w-0 flex-col">
        <h1 className="m-0 truncate text-[1.5625rem] leading-none font-bold tracking-[-0.025em]">
          {title}
        </h1>
        {meta && <p className="m-0 mt-1 truncate text-xs text-muted-foreground">{meta}</p>}
      </div>
      {children}
    </div>
  );
}

/** Whether the page is connected to the pipeline server; shown by icon and words, not colour. */
function ConnectionPill({
  connection,
  problem,
  title,
}: {
  connection: Connection;
  problem: string | null;
  title: string | undefined;
}) {
  const Icon = CONNECTION_ICONS[connection];
  return (
    <p
      className="m-0 inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
      title={title}
    >
      <Icon
        className={cn("size-3.5", connection === "connecting" && "motion-safe:animate-spin")}
        aria-hidden="true"
      />
      <span className="max-md:sr-only">{problem ?? CONNECTION_LABELS[connection]}</span>
    </p>
  );
}

function TopBar({ children }: { children: ReactNode }) {
  return (
    <header className="relative z-20 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-card/70 px-4 py-2 backdrop-blur">
      {children}
    </header>
  );
}

const CONNECTION_LABELS: Record<Connection, string> = {
  live: "Visuals connected",
  connecting: "Connecting visuals…",
  offline: "Visuals offline",
};

const CONNECTION_ICONS: Record<Connection, typeof Wifi> = {
  live: Wifi,
  connecting: LoaderCircle,
  offline: WifiOff,
};

/**
 * One class's lecture page. App renders it with `key={classId}`, so opening another
 * class starts fresh: that class's saved figures, a new transcript and a new
 * server session.
 */
export function Home() {
  const { classId = "" } = useParams();
  // This class's figures and favorites, saved as they change (Visual data only).
  const data = useData();
  const [visuals, dispatchVisuals] = useReducer(
    visualsReducer,
    classId,
    (id) => data.visuals.initial?.(id) ?? emptyVisuals,
  );
  // Transcript goes to the pipeline server; validated visuals come back onto the board.
  // With a signed-in student, the server saves this lecture and its figures to the class.
  const credentials = useCallback(() => data.credentials(classId), [data, classId]);
  const live = useLiveSession(dispatchVisuals, credentials);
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
  } = useSpeechRecognition({ sink: live.sink });
  // Detection calls the dev API, so it starts off under tests (no network in unit tests).
  const [detect, setDetect] = useState(import.meta.env.MODE !== "test");
  const detection = useDetection(segments, detect);
  const [textSize, setTextSize] = useState(loadTextSize);
  const [highlights, setHighlights] = useState(loadHighlights);
  const display = useDisplaySettings();
  const classes = useClasses(data.classes);
  const currentClass = classes.classes.find((c) => c.id === classId);
  const [savedError, setSavedError] = useState<string | null>(null);
  const deskRef = useRef<HTMLElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  // Ref for the scroll handler's hot path; state so the "Jump to newest" button renders.
  const followLatest = useRef(true);
  const [following, setFollowing] = useState(true);

  // Device storage keeps the whole board after every change; the database is written
  // by the server instead (figures) and by setFavorite (stars).
  useEffect(() => data.visuals.persist?.(classId, visuals), [data.visuals, classId, visuals]);

  // Earlier lectures' figures and favorites, from the database.
  useEffect(() => {
    const load = data.visuals.load;
    if (!load) return;
    let cancelled = false;
    void load(classId).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        dispatchVisuals({ type: "restore", visuals: result.value.visuals, pinned: result.value.favorites });
      } else {
        setSavedError(result.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [data.visuals, classId]);

  // Starring a figure updates the board at once, then the account; undone if that fails.
  const pinnedRef = useRef(visuals.pinned);
  useEffect(() => {
    pinnedRef.current = visuals.pinned;
  }, [visuals.pinned]);
  const stageDispatch = useCallback(
    (action: VisualsAction) => {
      dispatchVisuals(action);
      const setFavorite = data.visuals.setFavorite;
      if (action.type !== "toggle-pin" || !setFavorite) return;
      const favorite = !pinnedRef.current.includes(action.id);
      void setFavorite(action.id, favorite).then((result) => {
        if (result.ok) return;
        dispatchVisuals({ type: "toggle-pin", id: action.id });
        setSavedError(result.error);
      });
    },
    [data.visuals],
  );

  // The dashboard marks this class as the one opened last.
  const { markOpened } = classes;
  useEffect(() => {
    if (currentClass) markOpened(currentClass.id);
  }, [currentClass, markOpened]);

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
  }, [segments, interim, textSize, display.settings.transcriptFont]);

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

  // An unknown or deleted class goes back to the dashboard to choose again.
  if (classes.status === "loading") {
    return (
      <div className="modern grid h-svh place-items-center">
        <p role="status" className="m-0 text-muted-foreground">
          Loading class…
        </p>
      </div>
    );
  }
  if (!currentClass) return <Navigate to="/dashboard" replace />;
  const classMeta = [SUBJECTS[currentClass.subject], currentClass.term].filter(Boolean).join(" · ");

  if (!supported) {
    return (
      <div className="modern flex h-svh flex-col">
        <TopBar>
          <Brand title={currentClass.name} meta={classMeta} />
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
        <Brand title={currentClass.name} meta={classMeta}>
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
          <ConnectionPill
            connection={live.connection}
            problem={live.problem}
            title={
              live.pipeline
                ? `Detection: ${live.pipeline.detection}. Information: ${live.pipeline.information}. Generation: ${live.pipeline.generation}.`
                : undefined
            }
          />
        </Brand>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Yellow when on, in both themes: it stays the brightest, most distinct hue
              under every common colour-vision deficiency, and the fill plus border
              (not colour alone) shows the on state. */}
          <Button
            variant="outline"
            size="sm"
            className="border-input bg-transparent aria-pressed:border-toggle-hl-edge aria-pressed:bg-toggle-hl aria-pressed:font-bold aria-pressed:text-toggle-hl-foreground aria-pressed:hover:bg-toggle-hl/90 aria-pressed:hover:text-toggle-hl-foreground"
            aria-pressed={highlights}
            aria-label="Highlight key phrases"
            title="Highlight key phrases"
            onClick={() => setHighlights((on) => !on)}
          >
            <Highlighter aria-hidden="true" />
            <span className="max-md:sr-only">Highlight key phrases</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={detect}
            aria-label="Detect visuals"
            title="Detect visuals"
            onClick={() => setDetect((on) => !on)}
          >
            <ScanSearch aria-hidden="true" />
            <span className="max-xl:sr-only">Detect visuals</span>
          </Button>
          <Popover
            label="Display"
            trigger={
              <>
                <SlidersHorizontal aria-hidden="true" />
                <span className="max-sm:sr-only">Display</span>
              </>
            }
          >
            {() => (
              <DisplayPanel
                settings={display.settings}
                update={display.update}
                reset={() => {
                  display.reset();
                  setTextSize(DEFAULT_TEXT_SIZE);
                }}
                transcriptSize={textSize}
                transcriptSizeLimits={{ min: MIN_TEXT_SIZE, max: MAX_TEXT_SIZE, step: TEXT_SIZE_STEP }}
                onTranscriptSize={setTextSize}
              />
            )}
          </Popover>
          <Separator orientation="vertical" className="mx-1 h-5 max-sm:hidden" />
          {listening ? (
            <Button variant="destructive" aria-label="Stop listening" onClick={stop}>
              <Square className="fill-current" aria-hidden="true" />
              <span>
                Stop
                <span className="max-sm:hidden"> listening</span>
              </span>
            </Button>
          ) : (
            <Button aria-label="Start listening" onClick={start}>
              <Mic aria-hidden="true" />
              <span>
                Start
                <span className="max-sm:hidden"> listening</span>
              </span>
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

      {(savedError || (data.classes.kind === "database" && live.saving === false && live.savingNote)) && (
        <div className="px-4 pt-4">
          <p
            role="status"
            className="m-0 flex items-center gap-3 rounded-lg border border-input bg-card px-4 py-3 text-sm"
          >
            <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
            {savedError ?? live.savingNote}
          </p>
        </div>
      )}

      {detection.error && (
        <div className="px-4 pt-4">
          <p
            role="alert"
            className="m-0 flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm"
          >
            <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
            {detection.error}
          </p>
        </div>
      )}

      {/* On wide screens the student drags the handle (or uses arrow keys on it) to
          give the chalkboard more or less of the desk. */}
      <main
        ref={deskRef}
        className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_45svh] gap-4 p-4 lg:grid-cols-[minmax(0,var(--board-share))_1.5rem_minmax(18rem,1fr)] lg:grid-rows-1 lg:gap-x-1.5"
      >
        <VisualStage
          state={visuals}
          dispatch={stageDispatch}
          aside={
            detect ? (
              <DetectionSignals signals={detection.signals} classifier={detection.classifier} />
            ) : undefined
          }
        />
        <BoardSplitter
          value={display.settings.boardShare}
          onChange={(v) => display.update("boardShare", v)}
          containerRef={deskRef}
        />

        <Card className="relative min-h-0 overflow-hidden shadow-paper">
          <CardHeader>
            <CardTitle>Transcript</CardTitle>
            <div className="flex items-center gap-3">
              {detect && (
                <div className="text-xs">
                  <DetectionLegend />
                </div>
              )}
              {highlights && !detect && (
                <p className="m-0 flex items-center gap-1.5 text-xs">
                  <mark className="hl hl-term">Term</mark>
                  <mark className="hl hl-formula">Formula</mark>
                </p>
              )}
              {/* Clear lives with the transcript it erases, away from the display toggles. */}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  clear();
                  // A cleared transcript starts a fresh detection session.
                  live.restart();
                }}
                disabled={empty}
              >
                <Eraser aria-hidden="true" />
                Clear
              </Button>
            </div>
          </CardHeader>
          <div
            ref={transcriptRef}
            className="paper-lines min-h-0 flex-1 overflow-y-auto px-6 pt-[0.6em] pb-[1.75em] font-reading font-[450] focus-visible:outline-offset-[-3px]"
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
                  {detect ? (
                    <DetectionText
                      text={segment.text}
                      keywords={detection.keywordsBySegment.get(segment.id)}
                    />
                  ) : (
                    <TranscriptText text={segment.text} enabled={highlights} />
                  )}
                </p>
              ))}
            </div>
            {interim && (
              <p className="interim m-0 max-w-[60ch] text-foreground/80 italic" aria-hidden="true">
                {detect ? (
                  <DetectionText text={interim} />
                ) : (
                  <TranscriptText text={interim} enabled={highlights} interim />
                )}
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
