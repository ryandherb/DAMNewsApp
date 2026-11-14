import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";
import { detectionDevPlugin } from "./src/detection/devPlugin";

// `npm run dev` runs Vite (the page) and the pipeline server (server/index.ts) side
// by side. The page opens its socket on its own origin; Vite forwards /ws to the
// server, so dev and production (one Render service) use the same URL shape.
const PIPELINE_SERVER = `ws://localhost:${process.env["PORT"] ?? 8787}`;

export default defineConfig({
  plugins: [react(), tailwindcss(), detectionDevPlugin()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/ws": { target: PIPELINE_SERVER, ws: true },
    },
  },
});
