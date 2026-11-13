import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { detectionDevPlugin } from "./src/detection/devPlugin";

export default defineConfig({
  plugins: [react(), detectionDevPlugin()],
  test: {
    environment: "jsdom",
  },
  server: {
    host: true,
    port: 5173
  }
});
