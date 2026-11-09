// Usage: npm run demo:detection -- <transcript.txt> [--speed 1|10|0] [--json] [--out signals.jsonl] ...
// Replays a transcript through the detection agent (session -> prefilter -> classifier).
// Uses the LLM classifier when ANTHROPIC_API_KEY is set, otherwise the offline rules classifier.

import { appendFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { createDetectionAgent } from "../agent";
import { selectClassifier } from "../classifierFromEnv";
import { resolveColor } from "../render";
import { parseArgs, USAGE } from "./args";
import { delayBefore, formatSignalJson, formatSignalLine, parseTranscript, renderChunk, toTranscriptChunks } from "./replay";

const args = parseArgs(process.argv.slice(2));
if (args === null) {
  console.error(USAGE);
  process.exit(2);
}

const choice = selectClassifier(process.env, args.classifier);
if (!choice.ok) {
  console.error(choice.error);
  process.exit(2);
}
console.error(choice.value.description);

let raw: string;
try {
  raw = await readFile(args.file, "utf8");
} catch (err) {
  console.error(`Cannot read ${args.file}: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

const chunks = parseTranscript(raw);
if (chunks.length === 0) {
  console.error(`${args.file} has no transcript lines.`);
  process.exit(1);
}

const color = resolveColor(args.colorMode, process.stdout.isTTY === true, process.env);
// Output is never unmarked: without color, fall back to caret lines.
const marks = args.marks || !color;
const out = args.out;

const agent = createDetectionAgent({
  classifier: choice.value.classifier,
  onSignal: (signal) => {
    console.log(formatSignalLine(signal));
    if (args.json) console.log(formatSignalJson(signal));
    if (out !== null) {
      try {
        appendFileSync(out, `${JSON.stringify(signal)}\n`);
      } catch (err) {
        console.error(`Cannot write ${out}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  },
  onError: (event) => console.error(`! ${event.stage}: ${event.message}`),
});

const agentChunks = toTranscriptChunks(chunks, "demo");
for (const [i, chunk] of chunks.entries()) {
  const delay = delayBefore(chunks, i, args.speed);
  if (delay > 0) await sleep(delay);
  for (const line of renderChunk(chunk, { color, marks, escalate: false })) console.log(line);
  const agentChunk = agentChunks[i];
  if (agentChunk !== undefined) await agent.push(agentChunk);
}
agent.close();
