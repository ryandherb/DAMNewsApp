// Vite dev-server plugin: mounts the detection API at /api/detection/* on `npm run dev`, so the
// main app can use the real prefilter + classifier while GEMINI_API_KEY stays server-side.
// Server-only (node:http, env). Import it from vite.config.ts, never from client code.

import { existsSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { parsePreference, selectClassifier } from "./classifierFromEnv";
import { createRulesClassifier } from "./rulesClassifier";
import { DEFAULT_LLM_MODEL } from "./llmClassifier";
import { DETECTION_API_BASE } from "./apiBase";
import { createDetectionHandler } from "./demo/web";

export interface DetectionDevPluginOptions {
  /** Env file holding GEMINI_API_KEY / DETECTION_MODEL, relative to the Vite root. Variables already set win. */
  envFile?: string;
}

export function detectionDevPlugin(options: DetectionDevPluginOptions = {}): Plugin {
  return {
    name: "detection-dev-api",
    apply: "serve",
    configureServer(server) {
      const log = server.config.logger;
      const envPath = resolve(server.config.root, options.envFile ?? "src/detection/.env");
      if (existsSync(envPath)) process.loadEnvFile(envPath);

      const preference = parsePreference(process.env["DETECTION_CLASSIFIER"]);
      const choice = selectClassifier(process.env, preference ?? "auto");
      let classifier = createRulesClassifier();
      let label = "rules";
      if (preference === null || !choice.ok) {
        log.warn(`[detection] ${choice.ok ? 'DETECTION_CLASSIFIER must be "auto", "rules" or "llm"' : choice.error}; using rules.`);
      } else {
        classifier = choice.value.classifier;
        label = choice.value.kind === "llm" ? `LLM (${process.env["DETECTION_MODEL"] || DEFAULT_LLM_MODEL})` : "rules";
        log.info(`[detection] ${choice.value.description}`);
      }

      const handler = createDetectionHandler({ classifier, classifierLabel: label });
      // Connect strips the mount prefix, so req.url here is e.g. "/chunk".
      server.middlewares.use(DETECTION_API_BASE, (req, res) => {
        // The dev server may listen on the LAN (server.host); the API spends the API key, so it
        // only answers this machine.
        if (!isLoopback(req.socket.remoteAddress)) return sendStatus(res, 403, "detection API is local-only");
        const path = new URL(req.url ?? "/", "http://localhost").pathname;
        if (!handler.handle(req, res, path)) sendStatus(res, 404, "not found");
      });
      server.httpServer?.once("close", () => handler.close());
    },
  };
}

export function isLoopback(address: string | undefined): boolean {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function sendStatus(res: ServerResponse, status: number, error: string): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify({ error }));
}
