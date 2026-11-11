// Client hook: streams finalized transcript segments to the detection API (see devPlugin.ts) and
// collects the signals it returns. Browser-safe: no LLM code, no secrets.

import { useEffect, useReducer, useRef } from "react";
import { z } from "zod";
import { DETECTION_API_BASE } from "../apiBase";
import { detectionSignalSchema, type DetectionSignal } from "../contracts";

export interface DetectionSegment {
  id: string;
  text: string;
  /** Epoch ms when the segment started. */
  startedAt: number;
}

export interface DetectionState {
  /** e.g. "LLM (gemini-3.5-flash-lite)" or "rules"; null until the server answers. */
  classifier: string | null;
  signals: readonly DetectionSignal[];
  /** Keywords from signals whose window covers the segment, keyed by segment id. */
  keywordsBySegment: ReadonlyMap<string, readonly string[]>;
  /** Chunks sent but not yet answered. */
  pending: number;
  error: string | null;
}

const initialState: DetectionState = {
  classifier: null,
  signals: [],
  keywordsBySegment: new Map(),
  pending: 0,
  error: null,
};

type Action =
  | { type: "reset" }
  | { type: "info"; classifier: string }
  | { type: "sent" }
  | { type: "answered"; signals: readonly DetectionSignal[]; segmentIds: readonly string[][]; error: string | null }
  | { type: "failed"; error: string };

function reducer(state: DetectionState, action: Action): DetectionState {
  switch (action.type) {
    case "reset":
      return { ...initialState, classifier: state.classifier };
    case "info":
      return { ...state, classifier: action.classifier };
    case "sent":
      return { ...state, pending: state.pending + 1 };
    case "answered": {
      const keywordsBySegment = new Map(state.keywordsBySegment);
      action.signals.forEach((signal, i) => {
        for (const id of action.segmentIds[i] ?? []) {
          keywordsBySegment.set(id, [...(keywordsBySegment.get(id) ?? []), ...signal.keywords]);
        }
      });
      return {
        ...state,
        signals: [...state.signals, ...action.signals],
        keywordsBySegment,
        pending: state.pending - 1,
        error: action.error,
      };
    }
    case "failed":
      return { ...state, pending: state.pending - 1, error: action.error };
    default:
      return assertNever(action);
  }
}

function assertNever(x: never): never {
  throw new Error(`Unhandled action: ${JSON.stringify(x)}`);
}

const chunkResponseSchema = z.object({
  signals: z.array(detectionSignalSchema),
  errors: z.array(z.object({ stage: z.string(), message: z.string() })),
});
const infoResponseSchema = z.object({ classifier: z.string() });

interface SentSegment {
  id: string;
  startMs: number;
  endMs: number;
}

const newSessionId = () => `app-${crypto.randomUUID()}`;

/**
 * Sends each new segment once, in order, as a transcript chunk. Timestamps are relative to the
 * first segment. Clearing the transcript (segments becomes empty) starts a fresh detection session.
 */
export function useDetection(segments: readonly DetectionSegment[], enabled: boolean): DetectionState {
  const [state, dispatch] = useReducer(reducer, initialState);
  const sent = useRef<SentSegment[]>([]);
  const sessionId = useRef(newSessionId());
  const chain = useRef<Promise<void>>(Promise.resolve());
  const abort = useRef(new AbortController());

  const hasInfo = state.classifier !== null;
  useEffect(() => {
    if (!enabled || hasInfo) return;
    const controller = new AbortController();
    fetch(`${DETECTION_API_BASE}/info`, { signal: controller.signal })
      .then((res) => res.json())
      .then((json: unknown) => {
        const parsed = infoResponseSchema.safeParse(json);
        if (parsed.success) dispatch({ type: "info", classifier: parsed.data.classifier });
      })
      .catch(() => {
        if (!controller.signal.aborted) dispatch({ type: "info", classifier: "unavailable" });
      });
    return () => controller.abort();
  }, [enabled, hasInfo]);

  // Abort in-flight requests on unmount.
  useEffect(() => () => abort.current.abort(), []);

  useEffect(() => {
    if (segments.length === 0 && sent.current.length > 0) {
      abort.current.abort();
      abort.current = new AbortController();
      chain.current = Promise.resolve();
      sent.current = [];
      sessionId.current = newSessionId();
      dispatch({ type: "reset" });
      return;
    }
    if (!enabled) return;
    const origin = segments[0]?.startedAt ?? 0;
    const sentIds = new Set(sent.current.map((s) => s.id));
    segments.forEach((segment, i) => {
      if (sentIds.has(segment.id) || segment.text.trim() === "") return;
      const startMs = Math.max(0, segment.startedAt - origin);
      const nextStart = segments[i + 1]?.startedAt;
      const endMs = Math.max(startMs, (nextStart ?? Date.now()) - origin);
      sent.current.push({ id: segment.id, startMs, endMs });
      const body = JSON.stringify({ sessionId: sessionId.current, text: segment.text, startMs, endMs, isFinal: true });
      const signal = abort.current.signal;
      dispatch({ type: "sent" });
      chain.current = chain.current.then(() => postChunk(body, signal, sent.current, dispatch));
    });
  }, [segments, enabled]);

  return state;
}

async function postChunk(
  body: string,
  signal: AbortSignal,
  sentSegments: readonly SentSegment[],
  dispatch: (action: Action) => void,
): Promise<void> {
  if (signal.aborted) return;
  try {
    const res = await fetch(`${DETECTION_API_BASE}/chunk`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      signal,
    });
    const parsed = chunkResponseSchema.safeParse(await res.json());
    if (!res.ok || !parsed.success) {
      dispatch({ type: "failed", error: `Detection request failed (HTTP ${res.status}).` });
      return;
    }
    const { signals, errors } = parsed.data;
    const segmentIds = signals.map((s) =>
      sentSegments.filter((seg) => seg.startMs >= s.startMs && seg.endMs <= s.endMs).map((seg) => seg.id),
    );
    const error = errors.length > 0 ? `Classifier problem (${errors.map((e) => e.stage).join(", ")}); that chunk produced no signal.` : null;
    dispatch({ type: "answered", signals, segmentIds, error });
  } catch (err) {
    if (signal.aborted) return;
    dispatch({ type: "failed", error: `Detection unavailable: ${err instanceof Error ? err.message : String(err)}` });
  }
}
