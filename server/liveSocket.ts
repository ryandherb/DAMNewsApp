// The WebSocket endpoint at /ws. Checks Origin and rate limits at upgrade, validates
// every inbound message with the protocol schemas, and hands transcript to the
// client's PipelineSession. This is the only file that touches `ws`.

import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import type { Logger } from "pino";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import {
  ClientMessageSchema,
  CloseCodes,
  LIVE_SOCKET_PATH,
  MAX_MESSAGE_BYTES,
  parseMessage,
  type ServerEvent,
} from "../src/features/protocol";
import { createRateLimiter } from "./rateLimit";
import type { SessionRegistry } from "./sessions";
import type { PipelineSession } from "./pipelineSession";
import type { LectureStore } from "./lectureStore";
import { createLectureRecorder, NOT_SAVING_DETAIL } from "./lectureRecorder";

export interface LiveSocketOptions {
  registry: SessionRegistry;
  logger: Logger;
  allowedOrigins: readonly string[];
  trustProxy: boolean;
  /** New connections per IP per minute. Default 30. */
  connectionsPerMinute?: number;
  /** Messages per connection per 10 s. Speech is about one segment a second. Default 60. */
  messagesPer10s?: number;
  /** Ping interval; a client that misses one pong is dropped. Default 30 s. */
  heartbeatMs?: number;
  /** Where lectures are saved. Absent when the server has no database keys. */
  store?: LectureStore | null;
}

export interface LiveSocket {
  /** Close every connection (telling clients to reconnect later) and stop. */
  close(): void;
}

export function attachLiveSocket(server: Server, options: LiveSocketOptions): LiveSocket {
  const { registry, logger } = options;
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const connectLimit = createRateLimiter({ limit: options.connectionsPerMinute ?? 30, windowMs: 60_000 });
  const alive = new WeakMap<WebSocket, boolean>();
  /** Which socket currently owns each session, so a second tab replaces the first. */
  const owners = new Map<string, WebSocket>();

  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path !== LIVE_SOCKET_PATH) return reject(socket, 404, "Not Found");
    if (!originAllowed(req, options.allowedOrigins)) {
      logger.warn({ event: "upgrade-rejected", reason: "origin" }, "socket rejected");
      return reject(socket, 403, "Forbidden");
    }
    if (!connectLimit.allow(clientIp(req, options.trustProxy))) {
      logger.warn({ event: "upgrade-rejected", reason: "rate" }, "socket rejected");
      return reject(socket, 429, "Too Many Requests");
    }
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws));
  });

  function onConnection(ws: WebSocket): void {
    const connectionId = crypto.randomUUID().slice(0, 8);
    const log = logger.child({ connectionId });
    const messageLimit = createRateLimiter({ limit: options.messagesPer10s ?? 60, windowMs: 10_000 });
    let session: PipelineSession | null = null;
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    log.info("socket connected");

    const send = (event: ServerEvent) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event));
    };
    const fail = (code: number, reason: string) => {
      log.warn({ code, reason }, "closing socket");
      ws.close(code, reason);
    };

    ws.on("message", (data: RawData, isBinary: boolean) => {
      if (!messageLimit.allow("messages")) return fail(CloseCodes.rateLimited, "too many messages");
      if (isBinary) return fail(CloseCodes.protocolError, "binary messages are not accepted");
      const message = parseMessage(ClientMessageSchema, rawToString(data));
      if (message === null) return fail(CloseCodes.protocolError, "invalid message");

      switch (message.type) {
        case "session.start": {
          if (session !== null) return fail(CloseCodes.protocolError, "session already started");
          const entry = registry.getOrCreate(message.sessionId);
          if (entry === null) return fail(CloseCodes.rateLimited, "server is at capacity");
          const previous = owners.get(message.sessionId);
          if (previous && previous !== ws) previous.close(CloseCodes.replaced, "replaced by a newer connection");
          owners.set(message.sessionId, ws);
          session = entry.session;
          session.attach(send, message.resumeFromSeq, !entry.created);
          log.info({ sessionId: session.id, resumed: !entry.created }, "session attached");
          startRecording(session, message.token, message.classId);
          return;
        }
        case "transcript.segment":
          if (session === null) return fail(CloseCodes.protocolError, "send session.start first");
          session.addSegment(message);
          return;
        case "session.end":
          if (session !== null) {
            owners.delete(session.id);
            registry.end(session.id);
            session = null;
          }
          ws.close(1000, "session ended");
          return;
        default:
          return assertNever(message);
      }
    });

    ws.on("close", () => {
      if (session !== null && owners.get(session.id) === ws) {
        owners.delete(session.id);
        session.detach();
      }
      log.info("socket closed");
    });
    ws.on("error", (error) => log.warn({ err: { name: error.name, message: error.message } }, "socket error"));
  }

  /**
   * Saves the lecture when the server has a database and the client sent a login and
   * a class. Only the first connection to a session sets this up; a reconnect reuses it.
   */
  function startRecording(session: PipelineSession, token: string | undefined, classId: string | undefined): void {
    const store = options.store;
    if (!store) return;
    if (!token || !classId) {
      session.announce({ saving: false, detail: "Not saving: sign in and open a class to save lectures." });
      return;
    }
    // Claim the session first, so a reconnect doesn't start a second recorder.
    let recorder: ReturnType<typeof createLectureRecorder> | null = null;
    const claimed = session.observe({
      onVisual: (visual) => recorder?.onVisual(visual),
      onClose: (lectureMs) => recorder?.close(lectureMs),
    });
    if (!claimed) return;
    recorder = createLectureRecorder({ store, logger, sessionId: session.id, token, classId });
    void recorder.ready.then((state) =>
      session.announce(state.saving ? { saving: true } : { saving: false, detail: NOT_SAVING_DETAIL[state.reason] }),
    );
  }

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, options.heartbeatMs ?? 30_000);
  heartbeat.unref();

  return {
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.close(CloseCodes.shuttingDown, "server restarting");
      wss.close();
    },
  };
}

function reject(socket: Duplex, status: number, text: string): void {
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/** Same-host pages are always allowed; anything else must be listed. No Origin (non-browser) is refused. */
export function originAllowed(req: IncomingMessage, allowed: readonly string[]): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return false;
  if (allowed.includes(origin)) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = req.headers["x-forwarded-for"];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress ?? "unknown";
}

function rawToString(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  return data.toString("utf8");
}

function assertNever(x: never): never {
  throw new Error(`Unhandled message: ${JSON.stringify(x)}`);
}
