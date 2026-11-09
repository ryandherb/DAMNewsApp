// Usage: npm run demo:detection:web   (PORT=4173 by default)

import { parsePreference, selectClassifier } from "../classifierFromEnv";
import { DEFAULT_LLM_MODEL } from "../llmClassifier";
import { createDetectionServer } from "./web";

// The main app's Vite dev server (vite.config.ts) is on 5173; never collide with it.
const MAIN_APP_PORT = 5173;
const port = Number(process.env["PORT"] ?? 4173);

if (!Number.isInteger(port) || port < 1 || port > 65535 || port === MAIN_APP_PORT) {
  console.error(`Invalid PORT "${process.env["PORT"]}" (must be 1-65535 and not ${MAIN_APP_PORT}, the main app's port).`);
  process.exit(2);
}

const preference = parsePreference(process.env["DETECTION_CLASSIFIER"]);
if (preference === null) {
  console.error('DETECTION_CLASSIFIER must be "auto", "rules" or "llm".');
  process.exit(2);
}
const choice = selectClassifier(process.env, preference);
if (!choice.ok) {
  console.error(choice.error);
  process.exit(2);
}
console.log(choice.value.description);

const server = createDetectionServer({
  classifier: choice.value.classifier,
  classifierLabel: choice.value.kind === "llm" ? `LLM (${process.env["DETECTION_MODEL"] || DEFAULT_LLM_MODEL})` : "rules",
});
server.on("error", (err) => {
  console.error(`Server error: ${err.message}`);
  process.exit(1);
});
// Loopback only: this is a local demo.
server.listen(port, "127.0.0.1", () => {
  console.log(`Detection demo: http://127.0.0.1:${port}`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
