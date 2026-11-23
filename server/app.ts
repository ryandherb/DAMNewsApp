// Assembles the HTTP server: /healthz, the /ws socket, and the built client.
// index.ts runs it; tests start it on port 0.

import { createServer, type Server } from "node:http";
import type { Logger } from "pino";
import type { ServerConfig } from "./config";
import { attachLiveSocket } from "./liveSocket";
import type { PipelineDeps } from "./pipelineSession";
import { createSessionRegistry, type SessionRegistryOptions } from "./sessions";
import { createStaticHandler, SECURITY_HEADERS } from "./staticFiles";
import type { LectureStore } from "./lectureStore";

export interface App {
  server: Server;
  /** Drain: tell clients to reconnect, abort in-flight model calls, stop listening. */
  close(): Promise<void>;
}

export function createApp(
  config: ServerConfig,
  deps: PipelineDeps,
  logger: Logger,
  registryOptions?: SessionRegistryOptions,
  store: LectureStore | null = null,
): App {
  const registry = createSessionRegistry(deps, logger, registryOptions);
  const serveStatic = createStaticHandler(config.STATIC_DIR);

  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path === "/healthz") {
      res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ ok: true, sessions: registry.size() }));
      return;
    }
    serveStatic(req, res);
  });

  const live = attachLiveSocket(server, {
    registry,
    logger,
    allowedOrigins: config.ALLOWED_ORIGINS,
    trustProxy: config.TRUST_PROXY,
    store,
  });

  return {
    server,
    close() {
      live.close();
      registry.closeAll();
      return new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      });
    },
  };
}
