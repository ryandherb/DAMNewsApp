// The browser side of the live socket, outside React: connects, sends transcript,
// reconnects with backoff, and resumes by `seq` so no visual is missed or applied
// twice. useLiveSession wraps it; nothing else talks to the socket.

import type { Segment } from "../transcript/transcript";
import {
  CloseCodes,
  LIVE_SOCKET_PATH,
  PROTOCOL_VERSION,
  ServerEventSchema,
  parseMessage,
  type ClientMessage,
  type LiveVisual,
  type PipelineInfo,
} from "../protocol";

export type Connection = "connecting" | "live" | "offline";

export interface LiveStatus {
  connection: Connection;
  pipeline: PipelineInfo | null;
  /** User-facing reason when the connection won't come back by itself. */
  problem: string | null;
  /** Whether the server is saving this lecture to the class; null when it has no database. */
  saving: boolean | null;
  /** Why it isn't saving, in words the student can act on. */
  savingNote: string | null;
}

/** Who is listening and to which class, so the server can save the lecture. */
export interface LiveCredentials {
  /** Supabase access token. */
  token: string;
  /** classes.id the lecture belongs to. */
  classId: string;
}

/** The parts of the browser WebSocket this uses, so tests can pass a fake. */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface LiveConnectionOptions {
  url: string;
  onVisual: (visual: LiveVisual) => void;
  onRetract: (id: string) => void;
  onStatus: (status: LiveStatus) => void;
  createSocket?: (url: string) => SocketLike;
  now?: () => number;
  random?: () => number;
  /** Segments kept while disconnected; oldest dropped beyond this. Default 200. */
  maxQueue?: number;
  /**
   * Read on every (re)connect, so a refreshed token is used. Return null to stay
   * anonymous: the pipeline still runs, but nothing is saved.
   */
  credentials?: () => LiveCredentials | null;
}

export interface LiveConnection {
  /** Queue or send one final transcript segment. Never throws. */
  sendSegment(segment: Segment): void;
  /** End this session on the server and start a fresh one (e.g. after Clear). */
  restart(): void;
  /** End the session and stop reconnecting. */
  close(): void;
}

const OPEN = 1;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 10_000;

export function defaultSocketUrl(): string {
  const override = import.meta.env["VITE_LIVE_SOCKET_URL"] as string | undefined;
  if (override) return override;
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${window.location.host}${LIVE_SOCKET_PATH}`;
}

export function createLiveConnection(options: LiveConnectionOptions): LiveConnection {
  const createSocket = options.createSocket ?? ((url: string) => new WebSocket(url) as unknown as SocketLike);
  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;
  const maxQueue = options.maxQueue ?? 200;

  let sessionId = crypto.randomUUID();
  let lastSeq = 0;
  /** startedAt of the session's first segment; lecture time counts from here. */
  let originMs: number | null = null;
  let queue: ClientMessage[] = [];
  let socket: SocketLike | null = null;
  let started = false; // session.start sent on the current socket
  let attempts = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let status: LiveStatus = { connection: "connecting", pipeline: null, problem: null, saving: null, savingNote: null };

  function setStatus(next: Partial<LiveStatus>): void {
    status = { ...status, ...next };
    options.onStatus(status);
  }

  function open(): void {
    retryTimer = null;
    if (stopped) return;
    setStatus({ connection: "connecting" });
    const ws = createSocket(options.url);
    socket = ws;
    started = false;

    ws.onopen = () => {
      if (socket !== ws) return;
      ws.send(JSON.stringify({
        type: "session.start",
        protocolVersion: PROTOCOL_VERSION,
        sessionId,
        // TODO: real recording-policy acknowledgment UI. The server refuses without it.
        policyAck: true,
        ...(lastSeq > 0 ? { resumeFromSeq: lastSeq } : {}),
        ...(options.credentials?.() ?? {}),
      } satisfies ClientMessage));
      started = true;
      const pending = queue;
      queue = [];
      for (const message of pending) ws.send(JSON.stringify(message));
    };

    ws.onmessage = (event) => {
      if (socket !== ws || typeof event.data !== "string") return;
      const message = parseMessage(ServerEventSchema, event.data);
      if (message === null) {
        console.warn("Ignored an invalid message from the live server");
        return;
      }
      switch (message.type) {
        case "session.status":
          // A new session (e.g. the server restarted) starts counting again.
          lastSeq = message.resumed ? Math.max(lastSeq, message.seq) : message.seq;
          if (message.state === "ready") {
            attempts = 0;
            setStatus({
              connection: "live",
              pipeline: message.pipeline ?? null,
              problem: null,
              saving: message.saving ?? null,
              savingNote: message.saving === false ? (message.detail ?? null) : null,
            });
          } else {
            setStatus({ problem: message.detail ?? "The live server reported a problem." });
          }
          return;
        case "visual.upsert":
          if (message.seq <= lastSeq) return; // already applied
          lastSeq = message.seq;
          options.onVisual(message.visual);
          return;
        case "visual.retract":
          if (message.seq <= lastSeq) return;
          lastSeq = message.seq;
          options.onRetract(message.id);
          return;
        default: {
          const unhandled: never = message;
          return unhandled;
        }
      }
    };

    ws.onclose = (event) => {
      if (socket !== ws) return;
      socket = null;
      started = false;
      if (event.code === CloseCodes.replaced) {
        stopped = true;
        setStatus({ connection: "offline", problem: "Visuals moved to another tab or window for this lecture." });
        return;
      }
      setStatus({ connection: "offline" });
      scheduleReconnect();
    };

    // An error is always followed by close, which handles it.
    ws.onerror = () => {};
  }

  function scheduleReconnect(): void {
    if (stopped || retryTimer !== null) return;
    // Exponential backoff with jitter, so a restarted server isn't hit by every client at once.
    const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempts) * (0.5 + random() / 2);
    attempts += 1;
    retryTimer = setTimeout(open, delay);
  }

  function retire(): void {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
    const ws = socket;
    socket = null;
    if (ws === null) return;
    if (ws.readyState === OPEN && started) ws.send(JSON.stringify({ type: "session.end" } satisfies ClientMessage));
    ws.close(1000, "session ended");
  }

  open();

  return {
    sendSegment(segment) {
      const text = segment.text.trim();
      if (text === "") return;
      originMs ??= segment.startedAt;
      const startMs = Math.max(0, segment.startedAt - originMs);
      const endMs = Math.max(startMs, now() - originMs);
      const message: ClientMessage = { type: "transcript.segment", id: segment.id, text, startMs, endMs };
      if (socket !== null && socket.readyState === OPEN && started) {
        socket.send(JSON.stringify(message));
        return;
      }
      queue.push(message);
      if (queue.length > maxQueue) queue.splice(0, queue.length - maxQueue);
    },

    restart() {
      retire();
      sessionId = crypto.randomUUID();
      lastSeq = 0;
      originMs = null;
      queue = [];
      attempts = 0;
      stopped = false;
      setStatus({ problem: null });
      open();
    },

    close() {
      stopped = true;
      retire();
    },
  };
}
