// Usage: npm run eval -- [--classifier=mock|rules|live] [--set cases|holdout|all] [--trace <caseId>] [--sweep] [--no-cache]
// Pushes every case's chunks through the detection agent (fake clock) and prints the report.
// "mock" is an oracle that answers with each case's own labels (a pipeline ceiling, not accuracy).
// "live" calls the Gemini API (needs GEMINI_API_KEY; model from DETECTION_MODEL) and falls back to rules, with a notice, when the key is missing.
// --trace prints the full agent trace for one case (searched across both sets) and exits.

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { EVAL_USAGE, parseEvalArgs } from "./args";
import { createEvalDetector } from "./agentDetector";
import { evaluate, formatComparison, formatReport, formatSweep, formatTrace } from "./runEval";
import { evalCasesSchema, type EvalCase } from "./types";

// Load a gitignored .env (src/detection/.env first, then the working directory's). Existing
// environment variables win, and a missing file is fine.
for (const path of [fileURLToPath(new URL("../.env", import.meta.url)), ".env"]) {
  try {
    process.loadEnvFile(path);
  } catch (err) {
    if (!(err instanceof Error && "code" in err && err.code === "ENOENT")) throw err;
  }
}

const args = parseEvalArgs(process.argv.slice(2));
if (!args.ok) {
  console.error(`${args.error}\n${EVAL_USAGE}`);
  process.exit(2);
}
const { set, classifier, trace, sweep, noCache } = args.value;

async function loadFile(name: "cases" | "holdout"): Promise<EvalCase[]> {
  const url = new URL(`../__fixtures__/${name}.json`, import.meta.url);
  const parsed = evalCasesSchema.safeParse(JSON.parse(await readFile(url, "utf8")));
  if (!parsed.success) {
    console.error(`Invalid fixtures in ${name}.json:`, parsed.error.message);
    process.exit(1);
  }
  return parsed.data;
}

const sets: { name: "cases" | "holdout"; cases: EvalCase[] }[] = [];
for (const name of ["cases", "holdout"] as const) {
  if (trace !== undefined || set === "all" || set === name) sets.push({ name, cases: await loadFile(name) });
}
const everything = sets.flatMap((s) => s.cases);
if (new Set(everything.map((c) => c.id)).size !== everything.length) {
  console.error("Duplicate case ids across sets");
  process.exit(1);
}

const { detector, errors, notice, usage } = createEvalDetector(classifier, process.env, { cache: !noCache });
if (notice !== undefined) console.error(notice);

if (trace !== undefined) {
  const testCase = everything.find((c) => c.id === trace);
  if (testCase === undefined) {
    console.error(`No case with id "${trace}"`);
    process.exit(1);
  }
  const verdict = await detector(testCase.chunks, testCase);
  console.log(formatTrace(testCase, verdict.diagnostics?.traces ?? [], verdict.diagnostics?.classifierCalls ?? 0));
  console.log(`result: ${verdict.triggered ? `${verdict.subject}/${verdict.visualType}/${verdict.modeHint}` : "no trigger"}`);
  process.exit(0);
}

const reports = [];
for (const s of sets) reports.push({ name: s.name, report: await evaluate(detector, s.cases) });
console.log(`set: ${set} (${everything.length} cases)  classifier: ${classifier}`);
console.log("");
console.log(formatComparison(reports));
for (const { name, report } of reports) {
  console.log("");
  console.log(`=== ${name} ===`);
  console.log(formatReport(report));
}
if (sweep) {
  console.log("");
  console.log(formatSweep(reports));
}
const calls = usage?.() ?? [];
if (calls.length > 0) {
  const sorted = calls.map((c) => c.latencyMs).sort((a, b) => a - b);
  const pct = (p: number): number => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? 0;
  const avg = (f: (c: (typeof calls)[number]) => number): number => calls.reduce((a, c) => a + f(c), 0) / calls.length;
  console.log("");
  console.log(
    `LLM calls (uncached): ${calls.length}  avg tokens in/out: ${avg((c) => c.inputTokens).toFixed(0)}/${avg((c) => c.outputTokens).toFixed(0)}  latency p50/p95: ${pct(0.5)}/${pct(0.95)} ms`,
  );
}
if (errors().length > 0) {
  console.log("");
  console.log(`Agent errors (${errors().length}):`);
  for (const line of errors()) console.log(`  ${line}`);
}
