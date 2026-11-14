import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";
import { detectionDevPlugin } from "./src/detection/devPlugin";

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
    port: 5173
  }
});
