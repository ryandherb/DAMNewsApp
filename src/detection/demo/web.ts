// Tiny node:http server for the browser demo. No framework, no dependencies beyond zod.
// Exposes the real prefilter at POST /api/detect and serves demo/web/index.html.

import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { z } from "zod";
import { createDetectionAgent, type DetectionAgent } from "../agent";
import type { Classifier } from "../classifier";
import type { DetectionSignal } from "../contracts";
import { shouldEscalate } from "../prefilter";
import { createRulesClassifier } from "../rulesClassifier";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_TEXT_LENGTH = 20_000;
const INDEX_URL = new URL("../../../demo/web/index.html", import.meta.url);

const MAX_SESSIONS = 50;
const SESSION_TTL_MS = 10 * 60 * 1000;
const MAX_CHUNK_LENGTH = 10_000;

const bodySchema = z.object({ text: z.string().max(MAX_TEXT_LENGTH) });

const chunkBodySchema = z
  .object({
    sessionId: z.string().regex(/^[\w-]{1,64}$/),
    text: z.string().min(1).max(MAX_CHUNK_LENGTH),
    startMs: z.number().finite().nonnegative(),
    endMs: z.number().finite().nonnegative(),
    isFinal: z.boolean().default(true),
  })
  .refine((c) => c.endMs >= c.startMs, { path: ["endMs"], message: "endMs must be >= startMs" });

export interface WebServerOptions {
  /** Defaults to the offline rules classifier. */
  classifier?: Classifier;
  /** Shown on the page, e.g. "rules" or "LLM (gemini-3.5-flash-lite)". */
  classifierLabel?: string;
}

interface SessionEntry {
  agent: DetectionAgent;
  /** Signals/errors from the push currently being handled; per-session requests are serialized. */
  signals: DetectionSignal[];
  errors: { stage: string; message: string }[];
  chain: Promise<unknown>;
}

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "cache-control": "no-store",
  "content-security-policy":
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'",
} as const;

function send(res: ServerResponse, status: number, type: string, body: string): void {
  res.writeHead(status, { ...SECURITY_HEADERS, "content-type": type });
  res.end(body);
}

const sendJson = (res: ServerResponse, status: number, body: unknown) =>
  send(res, status, "application/json; charset=utf-8", JSON.stringify(body));

type BodyResult = { ok: true; value: string } | { ok: false; status: 413 };

async function readBody(req: IncomingMessage): Promise<BodyResult> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return { ok: false, status: 413 };
    chunks.push(chunk);
  }
  return { ok: true, value: Buffer.concat(chunks).toString("utf8") };
}

async function handleDetect(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readBody(req);
  if (!body.ok) {
    sendJson(res, 413, { error: "body too large" });
    req.resume();
    return;
  }
  let json: unknown;
  try {
    json = JSON.parse(body.value);
  } catch {
    sendJson(res, 400, { error: "invalid JSON" });
    return;
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    sendJson(res, 400, { error: "expected { text: string }" });
    return;
  }
  sendJson(res, 200, shouldEscalate(parsed.data.text));
}

export interface DetectionHandler {
  /**
   * Handles `/info`, `/detect` and `/chunk` (paths relative to wherever the handler is mounted).
   * Returns false, without touching `res`, for any other path.
   */
  handle(req: IncomingMessage, res: ServerResponse, path: string): boolean;
  /** Aborts in-flight classifier calls and drops all sessions. */
  close(): void;
}

/** The demo's request handling, reusable by any node:http-compatible server (e.g. Vite's dev server). */
export function createDetectionHandler(options: WebServerOptions = {}): DetectionHandler {
  const classifier = options.classifier ?? createRulesClassifier();
  const label = options.classifierLabel ?? "rules";
  // One agent per sessionId. Bounded, with TTL eviction; no module-level state.
  const sessions = new Map<string, SessionEntry>();

  function getSession(sessionId: string): SessionEntry | null {
    const existing = sessions.get(sessionId);
    if (existing) return existing;
    for (const [id, entry] of sessions) {
      if (entry.agent.isExpired()) {
        entry.agent.close();
        sessions.delete(id);
      }
    }
    if (sessions.size >= MAX_SESSIONS) return null;
    const entry: SessionEntry = {
      signals: [],
      errors: [],
      chain: Promise.resolve(),
      agent: createDetectionAgent({
        classifier,
        onSignal: (signal) => entry.signals.push(signal),
        onError: (event) => entry.errors.push(event),
        config: { ttlMs: SESSION_TTL_MS },
      }),
    };
    sessions.set(sessionId, entry);
    return entry;
  }

  async function handleChunk(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readBody(req);
    if (!body.ok) {
      sendJson(res, 413, { error: "body too large" });
      req.resume();
      return;
    }
    let json: unknown;
    try {
      json = JSON.parse(body.value);
    } catch {
      sendJson(res, 400, { error: "invalid JSON" });
      return;
    }
    const parsed = chunkBodySchema.safeParse(json);
    if (!parsed.success) {
      sendJson(res, 400, { error: "expected { sessionId, text, startMs, endMs, isFinal? }" });
      return;
    }
    const { sessionId, text, startMs, endMs, isFinal } = parsed.data;
    const entry = getSession(sessionId);
    if (entry === null) {
      sendJson(res, 503, { error: "too many active sessions" });
      return;
    }
    // Serialize pushes per session so a push's signals are attributed to its own response.
    const run = entry.chain.then(async () => {
      entry.signals = [];
      entry.errors = [];
      await entry.agent.push({ sessionId, text, startMs, endMs, isFinal });
      return { signals: entry.signals, errors: entry.errors };
    });
    entry.chain = run.catch(() => undefined);
    const { signals, errors } = await run;
    sendJson(res, 200, { ...shouldEscalate(text), signals, errors });
  }

  const routes: Record<string, { method: string; run: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void }> = {
    "/info": { method: "GET", run: (_req, res) => sendJson(res, 200, { classifier: label }) },
    "/detect": { method: "POST", run: handleDetect },
    "/chunk": { method: "POST", run: handleChunk },
  };

  return {
    handle(req, res, path) {
      const route = Object.hasOwn(routes, path) ? routes[path] : undefined;
      if (route === undefined) return false;
      const run = async () => {
        if (req.method !== route.method) return sendJson(res, 405, { error: "method not allowed" });
        return route.run(req, res);
      };
      run().catch(() => {
        if (!res.headersSent) sendJson(res, 500, { error: "internal error" });
        else res.end();
      });
      return true;
    },
    close() {
      for (const entry of sessions.values()) entry.agent.close();
      sessions.clear();
    },
  };
}

export function createDetectionServer(options: WebServerOptions = {}): Server {
  const handler = createDetectionHandler(options);
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path === "/" || path === "/index.html") {
      if (req.method !== "GET") return sendJson(res, 405, { error: "method not allowed" });
      readFile(INDEX_URL, "utf8").then(
        (html) => send(res, 200, "text/html; charset=utf-8", html),
        () => sendJson(res, 500, { error: "internal error" }),
      );
      return;
    }
    if (path.startsWith("/api/") && handler.handle(req, res, path.slice("/api".length))) return;
    sendJson(res, 404, { error: "not found" });
  });
  // Abort in-flight classifier calls and drop sessions on shutdown.
  server.on("close", () => handler.close());
  return server;
}
