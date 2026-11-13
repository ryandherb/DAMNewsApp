export const SETS = ["cases", "holdout", "all"] as const;
export type CaseSet = (typeof SETS)[number];
export const CLASSIFIER_CHOICES = ["mock", "rules", "live"] as const;
export type ClassifierChoice = (typeof CLASSIFIER_CHOICES)[number];

export const EVAL_USAGE = "Usage: npm run eval -- [--classifier=mock|rules|live] [--set cases|holdout|all] [--trace <caseId>] [--sweep] [--no-cache]";

export interface EvalArgs {
  set: CaseSet;
  classifier: ClassifierChoice;
  /** When set, print the full agent trace for this case and exit. */
  trace?: string;
  /** Print precision/recall per set at several confidence thresholds. */
  sweep: boolean;
  /** Bypass the on-disk cache of live classifier responses. */
  noCache: boolean;
}

export type ParsedEvalArgs = { ok: true; value: EvalArgs } | { ok: false; error: string };

/** Accepts `--flag value` and `--flag=value`. Defaults: `--set cases`, `--classifier rules`. */
export function parseEvalArgs(argv: readonly string[]): ParsedEvalArgs {
  const value: EvalArgs = { set: "cases", classifier: "rules", sweep: false, noCache: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--sweep") {
      value.sweep = true;
      continue;
    }
    if (arg === "--no-cache") {
      value.noCache = true;
      continue;
    }
    const eq = arg.indexOf("=");
    const name = arg.startsWith("--") && eq !== -1 ? arg.slice(0, eq) : arg;
    const given = arg.startsWith("--") && eq !== -1 ? arg.slice(eq + 1) : argv[++i];
    if (name === "--set") {
      const set = SETS.find((s) => s === given);
      if (set === undefined) return { ok: false, error: `--set must be one of: ${SETS.join(", ")} (got ${given ?? "nothing"})` };
      value.set = set;
    } else if (name === "--classifier") {
      const classifier = CLASSIFIER_CHOICES.find((c) => c === given);
      if (classifier === undefined) {
        return { ok: false, error: `--classifier must be one of: ${CLASSIFIER_CHOICES.join(", ")} (got ${given ?? "nothing"})` };
      }
      value.classifier = classifier;
    } else if (name === "--trace") {
      if (given === undefined || given === "" || given.startsWith("--")) return { ok: false, error: "--trace needs a case id" };
      value.trace = given;
    } else {
      return { ok: false, error: `unknown argument: ${arg}` };
    }
  }
  return { ok: true, value };
}
