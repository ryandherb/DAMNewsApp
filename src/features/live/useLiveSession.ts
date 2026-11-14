import { useEffect, useMemo, useRef, useState, type Dispatch } from "react";
import type { TranscriptSink } from "../speech/transcriptSink";
import type { VisualsAction } from "../visuals/visualsState";
import { createLiveConnection, defaultSocketUrl, type LiveConnection, type LiveStatus } from "./liveConnection";
import { toPrototypeVisual } from "./toPrototypeVisual";

export interface LiveSession extends LiveStatus {
  /** Pass to useSpeechRecognition({ sink }). */
  sink: TranscriptSink;
  /** Start a fresh server session, e.g. when the transcript is cleared. */
  restart(): void;
}

const INITIAL: LiveStatus = { connection: "connecting", pipeline: null, problem: null };

/**
 * Connects this page to the pipeline server for as long as it's mounted: transcript
 * goes out through `sink`, validated visuals come back into `dispatch`.
 */
export function useLiveSession(dispatch: Dispatch<VisualsAction>): LiveSession {
  const [status, setStatus] = useState<LiveStatus>(() =>
    typeof WebSocket === "undefined" ? { ...INITIAL, connection: "offline", problem: "This browser can't open a live connection." } : INITIAL,
  );
  const connection = useRef<LiveConnection | null>(null);

  useEffect(() => {
    if (typeof WebSocket === "undefined") return;
    const live = createLiveConnection({
      url: defaultSocketUrl(),
      onVisual: (visual) => dispatch({ type: "upsert", visual: toPrototypeVisual(visual) }),
      onRetract: (id) => dispatch({ type: "retract", id }),
      onStatus: setStatus,
    });
    connection.current = live;
    return () => {
      live.close();
      connection.current = null;
    };
  }, [dispatch]);

  const sink = useMemo<TranscriptSink>(() => ({ sendSegment: (segment) => connection.current?.sendSegment(segment) }), []);
  const restart = useMemo(() => () => connection.current?.restart(), []);

  return { ...status, sink, restart };
}
