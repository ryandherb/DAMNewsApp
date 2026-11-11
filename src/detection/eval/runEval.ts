import type { ModeHint, Subject, VisualType } from "../contracts";
import type { Detector, EvalCase } from "./types";

export const TYPES: readonly VisualType[] = ["formula", "graph", "timeline", "none"];

export type MissKind = "false-negative" | "false-positive" | "wrong-type" | "wrong-subject" | "wrong-mode";

export interface Miss {
  id: string;
  kind: MissKind;
  expectedType: VisualType;
  predictedType: VisualType;
  expectedSubject: Subject;
  predictedSubject: Subject;
  expectedMode: ModeHint;
  predictedMode: ModeHint;
  noisyAsr: boolean;
}

/** "subject/visualType", e.g. "econ/graph". */
export type CategoryKey = `${Subject}/${VisualType}`;

export interface EvalReport {
  total: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  trueNegatives: number;
  /** null when undefined (no predicted / no actual positives). */
  precision: number | null;
  recall: number | null;
  /** Of scored true positives, the share whose predicted subject matched. null if none. */
  subjectAccuracy: number | null;
  /** Of scored true positives, the share whose predicted visualType matched. null if none. */
  visualTypeAccuracy: number | null;
  /** Of scored true positives, the share whose predicted modeHint matched. null if none. */
  modeAccuracy: number | null;
  /** True positives left out of the category metrics because their label is flagged ambiguous. */
  ambiguousExcluded: number;
  /** visualTypeConfusion[expected][predicted] over ALL cases; a non-triggering result is predicted "none". */
  visualTypeConfusion: Record<VisualType, Record<VisualType, number>>;
  /** categoryConfusion[expected][predicted] over scored (non-ambiguous) true positives only. Sparse. */
  categoryConfusion: Partial<Record<CategoryKey, Partial<Record<CategoryKey, number>>>>;
  misses: Miss[];
}

function emptyConfusion(): EvalReport["visualTypeConfusion"] {
  const row = () => ({ formula: 0, graph: 0, timeline: 0, none: 0 });
  return { formula: row(), graph: row(), timeline: row(), none: row() };
}

function ratio(num: number, den: number): number | null {
  return den === 0 ? null : num / den;
}

export async function evaluate(detector: Detector, cases: readonly EvalCase[]): Promise<EvalReport> {
  const visualTypeConfusion = emptyConfusion();
  const categoryConfusion: EvalReport["categoryConfusion"] = {};
  const misses: Miss[] = [];
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  let scored = 0;
  let ambiguousExcluded = 0;
  let subjectCorrect = 0;
  let visualTypeCorrect = 0;
  let modeCorrect = 0;

  for (const testCase of cases) {
    const verdict = await detector(testCase.chunks, testCase);
    const predicted: VisualType = verdict.triggered ? verdict.visualType : "none";
    const expected: VisualType = testCase.shouldTrigger ? testCase.expectedVisualType : "none";
    visualTypeConfusion[expected][predicted] += 1;

    const base = {
      id: testCase.id,
      expectedType: expected,
      predictedType: predicted,
      expectedSubject: testCase.expectedSubject,
      predictedSubject: verdict.subject,
      expectedMode: testCase.expectedMode,
      predictedMode: verdict.modeHint,
      noisyAsr: testCase.noisyAsr,
    };
    if (testCase.shouldTrigger && verdict.triggered) {
      tp += 1;
      if (testCase.ambiguous === true) {
        ambiguousExcluded += 1;
        continue;
      }
      scored += 1;
      const subjectOk = verdict.subject === testCase.expectedSubject;
      const typeOk = predicted === expected;
      const modeOk = verdict.modeHint === testCase.expectedMode;
      if (modeOk) modeCorrect += 1;
      if (subjectOk) subjectCorrect += 1;
      if (typeOk) visualTypeCorrect += 1;
      const row = (categoryConfusion[`${testCase.expectedSubject}/${expected}`] ??= {});
      const column: CategoryKey = `${verdict.subject}/${predicted}`;
      row[column] = (row[column] ?? 0) + 1;
      if (!typeOk) misses.push({ ...base, kind: "wrong-type" });
      else if (!subjectOk) misses.push({ ...base, kind: "wrong-subject" });
      else if (!modeOk) misses.push({ ...base, kind: "wrong-mode" });
    } else if (testCase.shouldTrigger) {
      fn += 1;
      misses.push({ ...base, kind: "false-negative" });
    } else if (verdict.triggered) {
      fp += 1;
      misses.push({ ...base, kind: "false-positive" });
    } else {
      tn += 1;
    }
  }

  return {
    total: cases.length,
    truePositives: tp,
    falsePositives: fp,
    falseNegatives: fn,
    trueNegatives: tn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    subjectAccuracy: ratio(subjectCorrect, scored),
    visualTypeAccuracy: ratio(visualTypeCorrect, scored),
    modeAccuracy: ratio(modeCorrect, scored),
    ambiguousExcluded,
    visualTypeConfusion,
    categoryConfusion,
    misses,
  };
}

function pct(value: number | null): string {
  return value === null ? "n/a" : `${(value * 100).toFixed(1)}%`;
}

/** Print only rows/columns that have a non-zero count, so the 16x16 category space stays readable. */
function formatCategoryMatrix(matrix: EvalReport["categoryConfusion"]): string[] {
  const rows = Object.keys(matrix).sort() as CategoryKey[];
  if (rows.length === 0) return ["  (no scored true positives)"];
  const columns = [
    ...new Set(rows.flatMap((r) => Object.keys(matrix[r] ?? {}) as CategoryKey[])),
  ].sort();
  const labelWidth = Math.max("expected".length, ...rows.map((r) => r.length));
  const colWidth = Math.max(...columns.map((c) => c.length)) + 1;
  const lines = [["expected".padEnd(labelWidth), ...columns.map((c) => c.padStart(colWidth))].join(" ")];
  for (const row of rows) {
    lines.push(
      [row.padEnd(labelWidth), ...columns.map((c) => String(matrix[row]?.[c] ?? 0).padStart(colWidth))].join(" "),
    );
  }
  return lines;
}

export function formatReport(report: EvalReport): string {
  const lines: string[] = [];
  lines.push(`Cases: ${report.total}  TP ${report.truePositives}  FP ${report.falsePositives}  FN ${report.falseNegatives}  TN ${report.trueNegatives}`);
  lines.push(`Precision: ${pct(report.precision)}  Recall: ${pct(report.recall)}`);
  lines.push(
    `Subject accuracy: ${pct(report.subjectAccuracy)}  VisualType accuracy: ${pct(report.visualTypeAccuracy)}  Mode accuracy: ${pct(report.modeAccuracy)}  (scored true positives only; ${report.ambiguousExcluded} ambiguous excluded)`,
  );
  lines.push("");
  lines.push("Category confusion, subject/visualType (true positives only; rows = expected, columns = predicted):");
  lines.push(...formatCategoryMatrix(report.categoryConfusion));
  lines.push("");
  lines.push("VisualType confusion, all cases (rows = expected, columns = predicted):");
  const width = 10;
  lines.push(["expected".padEnd(width), ...TYPES.map((t) => t.padStart(width))].join(" "));
  for (const expected of TYPES) {
    lines.push([expected.padEnd(width), ...TYPES.map((p) => String(report.visualTypeConfusion[expected][p]).padStart(width))].join(" "));
  }
  lines.push("");
  const label = (subject: Subject, type: VisualType, mode: ModeHint) => `${subject}/${type}/${mode}`;
  const section = (title: string, kinds: readonly MissKind[], describe: (m: Miss) => string) => {
    const rows = report.misses.filter((m) => kinds.includes(m.kind));
    lines.push(`${title} (${rows.length}):`);
    if (rows.length === 0) lines.push("  (none)");
    for (const m of rows) lines.push(`  ${m.id}  ${describe(m)}${m.noisyAsr ? " [noisy]" : ""}`);
  };
  section("False positives (triggered, should not have)", ["false-positive"], (m) =>
    `predicted=${label(m.predictedSubject, m.predictedType, m.predictedMode)}`,
  );
  lines.push("");
  section("Misses (should have triggered, did not)", ["false-negative"], (m) =>
    `expected=${label(m.expectedSubject, m.expectedType, m.expectedMode)}`,
  );
  lines.push("");
  section("Wrong category (triggered, but subject, visualType or mode differs)", ["wrong-type", "wrong-subject", "wrong-mode"], (m) =>
    `expected=${label(m.expectedSubject, m.expectedType, m.expectedMode)} predicted=${label(m.predictedSubject, m.predictedType, m.predictedMode)}`,
  );
  return lines.join("\n");
}
