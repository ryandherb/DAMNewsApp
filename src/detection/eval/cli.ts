import { readFile } from "node:fs/promises";
import { alwaysFalseDetector } from "./placeholderDetector";
import { evaluate, formatReport } from "./runEval";
import { evalCasesSchema } from "./types";

const fixturePath = new URL("../__fixtures__/cases.json", import.meta.url);
const parsed = evalCasesSchema.safeParse(JSON.parse(await readFile(fixturePath, "utf8")));
if (!parsed.success) {
  console.error("Invalid fixtures:", parsed.error.message);
  process.exit(1);
}

// Swap in the real detector here once it exists.
const report = await evaluate(alwaysFalseDetector, parsed.data);
console.log(formatReport(report));
