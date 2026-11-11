// Usage: npm run eval -- [--classifier=mock|rules] [--set cases|holdout|all]
// Pushes every case's chunks through the detection agent (fake clock) and prints the report.
// "mock" is an oracle that answers with each case's own labels (a pipeline ceiling, not accuracy).

import { readFile } from "node:fs/promises";
import { EVAL_USAGE, parseEvalArgs } from "./args";
import { createEvalDetector } from "./agentDetector";
import { evaluate, formatReport } from "./runEval";
import { evalCasesSchema, type EvalCase } from "./types";

const args = parseEvalArgs(process.argv.slice(2));
if (!args.ok) {
  console.error(`${args.error}\n${EVAL_USAGE}`);
  process.exit(2);
}
const { set, classifier } = args.value;

async function loadFile(name: "cases" | "holdout"): Promise<EvalCase[]> {
  const url = new URL(`../__fixtures__/${name}.json`, import.meta.url);
  const parsed = evalCasesSchema.safeParse(JSON.parse(await readFile(url, "utf8")));
  if (!parsed.success) {
    console.error(`Invalid fixtures in ${name}.json:`, parsed.error.message);
    process.exit(1);
  }
  return parsed.data;
}

const cases = set === "all" ? [...(await loadFile("cases")), ...(await loadFile("holdout"))] : await loadFile(set);
if (new Set(cases.map((c) => c.id)).size !== cases.length) {
  console.error("Duplicate case ids across sets");
  process.exit(1);
}

const { detector, errors } = createEvalDetector(classifier);
const report = await evaluate(detector, cases);
console.log(`set: ${set} (${cases.length} cases)  classifier: ${classifier}`);
console.log(formatReport(report));
if (errors().length > 0) {
  console.log("");
  console.log(`Agent errors (${errors().length}):`);
  for (const line of errors()) console.log(`  ${line}`);
}
