// Server entry point: `npm run dev:server` (watch) or `npm start` (production).

import { existsSync } from "node:fs";
import pino from "pino";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createPipelineDeps } from "./pipelineFactory";
import { createSupabaseLectureStore } from "./lectureStore";

// Local secrets. Variables already in the environment (e.g. on Render) win.
for (const file of [".env", "src/detection/.env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const config = loadConfig(process.env);
if (!config.ok) {
  console.error(`Invalid server configuration: ${config.error}`);
  process.exit(1);
}

const logger = pino({ level: config.value.LOG_LEVEL });
const secretKey = config.value.SUPABASE_SECRET_KEY ?? config.value.SUPABASE_SERVICE_ROLE_KEY;
const store =
  config.value.SUPABASE_URL && secretKey ? createSupabaseLectureStore(config.value.SUPABASE_URL, secretKey) : null;
logger.info({ saving: store !== null }, store ? "lectures are saved to the database" : "no database keys: lectures are not saved");
const app = createApp(config.value, createPipelineDeps(config.value, logger), logger, undefined, store);

app.server.listen(config.value.PORT, config.value.HOST, () => {
  logger.info({ port: config.value.PORT }, "server listening");
});

let stopping = false;
function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "shutting down");
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  app.close().then(() => process.exit(0));
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
