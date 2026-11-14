// Serves the built client (`npm run build` → dist/) so one service hosts both the
// page and the socket: one URL, no CORS. Unknown paths without an extension get
// index.html, so client-side routes like /home work on reload.

import { createReadStream, existsSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

export const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
} as const;

export type StaticHandler = (req: IncomingMessage, res: ServerResponse) => void;

export function createStaticHandler(dir: string): StaticHandler {
  const root = resolve(dir);
  const index = join(root, "index.html");

  return (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, SECURITY_HEADERS).end();
      return;
    }
    if (!existsSync(index)) {
      res.writeHead(404, { ...SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8" });
      res.end("Client not built. In development open the Vite URL; in production run `npm run build`.");
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    } catch {
      res.writeHead(400, SECURITY_HEADERS).end();
      return;
    }
    const candidate = resolve(root, `.${pathname}`);
    // Never serve anything outside dist/ (e.g. /../.env).
    const inside = candidate === root || candidate.startsWith(root + sep);
    let file = index;
    if (inside && existsSync(candidate) && statSync(candidate).isFile()) file = candidate;
    else if (extname(pathname) !== "") {
      res.writeHead(404, SECURITY_HEADERS).end();
      return;
    }
    // Vite fingerprints everything in assets/, so it can be cached forever.
    const immutable = file.startsWith(join(root, "assets") + sep);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).pipe(res);
  };
}
