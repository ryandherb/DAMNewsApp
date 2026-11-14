import type { ModeHint, Subject, VisualType } from "../contracts";
import type { TraceStage } from "../agent";
import type { ChunkTrace, Detector, EvalCase } from "./types";

export const TYPES: readonly VisualType[] = ["formula", "graph", "timeline", "none"];

export type MissKind = "false-negative" | "false-positive" | "wrong-type" | "wrong-subject" | "wrong-mode";

/**
 * Pipeline order, earliest to latest. "cooldown"/"duplicate" can also be reported after the
 * classifier ran (session admission), so this ranks how far a chunk got, not strict call order.
 */
export const STAGE_ORDER: readonly TraceStage[] = [
  "no-escalate",
  "held",
  "cooldown",
  "duplicate",
  "classifier-rejected",
  "below-threshold",
  "emitted",
];

export interface FurthestStage {
  stage: TraceStage;
  chunk: number;
  confidence?: number;
}

/** The trace that got furthest through the pipeline; later chunks win ties. Undefined without traces. */
export function furthestStage(traces: readonly ChunkTrace[]): FurthestStage | undefined {
  let best: ChunkTrace | undefined;
  for (const t of traces) {
    if (best === undefined || STAGE_ORDER.indexOf(t.stage) >= STAGE_ORDER.indexOf(best.stage)) best = t;
  }
  if (best === undefined) return undefined;
  return { stage: best.stage, chunk: best.chunk, ...(best.confidence !== undefined ? { confidence: best.confidence } : {}) };
}

export type StageCounts = Record<TraceStage, number>;

export interface TypeRecall {
  triggered: number;
  total: number;
  /** null when the set has no positives of this type. */
  recall: number | null;
}

export interface Miss {
  /** Furthest pipeline stage any chunk reached; only for detectors that report traces. */
  furthest?: FurthestStage;
  classifierCalls?: number;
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
  /** Recall (case triggered at all) among positives of each expected visualType. */
  recallByType: Record<"formula" | "graph" | "timeline", TypeRecall>;
  /** Stage tallies over false negatives and false positives. All zero without traces. */
  stageCounts: { falseNegatives: StageCounts; falsePositives: StageCounts };
  /**
   * Per case: whether it should trigger and the highest confidence the classifier gave to a
   * visualize-worthy answer (null if none or no traces). Feeds `--sweep`.
   */
  candidates: SweepCandidate[];
  /** null when the detector reports no diagnostics. */
  classifierCalls: { total: number; perCase: number; max: number } | null;
}

export interface SweepCandidate {
  shouldTrigger: boolean;
  confidence: number | null;
}

export const SWEEP_THRESHOLDS: readonly number[] = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

function emptyStageCounts(): StageCounts {
  return { "no-escalate": 0, held: 0, cooldown: 0, duplicate: 0, "classifier-rejected": 0, "below-threshold": 0, emitted: 0 };
}

function emptyConfusion(): EvalReport["visualTypeConfusion"] {
  const row = () => ({ formula: 0, graph: 0, timeline: 0, none: 0 });
  return { formula: row(), graph: row(), timeline: row(), none: row() };
}

function ratio(num: number, den: number): number | null {
  return den === 0 ? null : num / den;
}

function withRecall(t: TypeRecall): TypeRecall {
  return { ...t, recall: ratio(t.triggered, t.total) };
}

export async function evaluate(detector: Detector, cases: readonly EvalCase[]): Promise<EvalReport> {
  const visualTypeConfusion = emptyConfusion();
  const categoryConfusion: EvalReport["categoryConfusion"] = {};
  const misses: Miss[] = [];
  const recallByType: EvalReport["recallByType"] = {
    formula: { triggered: 0, total: 0, recall: null },
    graph: { triggered: 0, total: 0, recall: null },
    timeline: { triggered: 0, total: 0, recall: null },
  };
  const stageCounts = { falseNegatives: emptyStageCounts(), falsePositives: emptyStageCounts() };
  let callTotal = 0;
  let callMax = 0;
  let sawDiagnostics = false;
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  let scored = 0;
  let ambiguousExcluded = 0;
  let subjectCorrect = 0;
  let visualTypeCorrect = 0;
  let modeCorrect = 0;
  const candidates: SweepCandidate[] = [];

  for (const testCase of cases) {
    const verdict = await detector(testCase.chunks, testCase);
    let best: number | null = null;
    for (const t of verdict.diagnostics?.traces ?? []) {
      const c = t.classification;
      if (c === undefined || !c.shouldVisualize || c.visualType === "none") continue;
      best = best === null ? c.confidence : Math.max(best, c.confidence);
    }
    candidates.push({ shouldTrigger: testCase.shouldTrigger, confidence: best });
    if (verdict.diagnostics !== undefined) {
      sawDiagnostics = true;
      callTotal += verdict.diagnostics.classifierCalls;
      callMax = Math.max(callMax, verdict.diagnostics.classifierCalls);
    }
    const furthest = verdict.diagnostics === undefined ? undefined : furthestStage(verdict.diagnostics.traces);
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
      ...(furthest !== undefined ? { furthest } : {}),
      ...(verdict.diagnostics !== undefined ? { classifierCalls: verdict.diagnostics.classifierCalls } : {}),
    };
    if (testCase.shouldTrigger && expected !== "none") {
      const bucket = recallByType[expected];
      bucket.total += 1;
      if (verdict.triggered) bucket.triggered += 1;
    }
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
      if (furthest !== undefined) stageCounts.falseNegatives[furthest.stage] += 1;
      misses.push({ ...base, kind: "false-negative" });
    } else if (verdict.triggered) {
      fp += 1;
      if (furthest !== undefined) stageCounts.falsePositives[furthest.stage] += 1;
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
    recallByType: {
      formula: withRecall(recallByType.formula),
      graph: withRecall(recallByType.graph),
      timeline: withRecall(recallByType.timeline),
    },
    stageCounts,
    candidates,
    classifierCalls: sawDiagnostics
      ? { total: callTotal, perCase: callTotal / Math.max(cases.length, 1), max: callMax }
      : null,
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
    for (const m of rows) lines.push(`  ${m.id}  ${describe(m)}${m.noisyAsr ? " [noisy]" : ""}${describeTrace(m)}`);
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
  lines.push("");
  lines.push(...formatStageTable(report));
  return lines.join("\n");
}

function describeTrace(m: Miss): string {
  const parts: string[] = [];
  if (m.furthest !== undefined) {
    const conf = m.furthest.confidence !== undefined ? `, conf ${m.furthest.confidence.toFixed(2)}` : "";
    parts.push(`furthest=${m.furthest.stage} (chunk ${m.furthest.chunk}${conf})`);
  }
  if (m.classifierCalls !== undefined) parts.push(`calls=${m.classifierCalls}`);
  return parts.length === 0 ? "" : `  ${parts.join(" ")}`;
}

/** Stage counts for misses vs false positives: where in the pipeline each one stopped. */
function formatStageTable(report: EvalReport): string[] {
  const width = Math.max(...STAGE_ORDER.map((s) => s.length), "furthest stage".length);
  const lines = ["Furthest stage reached (misses = false negatives; false positives always end at 'emitted'):"];
  lines.push(["furthest stage".padEnd(width), "misses".padStart(7), "false pos".padStart(10)].join(" "));
  for (const stage of STAGE_ORDER) {
    lines.push(
      [
        stage.padEnd(width),
        String(report.stageCounts.falseNegatives[stage]).padStart(7),
        String(report.stageCounts.falsePositives[stage]).padStart(10),
      ].join(" "),
    );
  }
  return lines;
}

/** Side-by-side headline metrics per named set, with per-visualType recall and classifier calls. */
export function formatComparison(sets: readonly { name: string; report: EvalReport }[]): string {
  const labelWidth = 28;
  const colWidth = Math.max(12, ...sets.map((s) => s.name.length + 1));
  const row = (label: string, cell: (r: EvalReport) => string) =>
    [label.padEnd(labelWidth), ...sets.map((s) => cell(s.report).padStart(colWidth))].join(" ");
  const recall = (t: TypeRecall) => (t.total === 0 ? "n/a" : `${pct(t.recall)} (${t.triggered}/${t.total})`);
  const calls = (r: EvalReport) => (r.classifierCalls === null ? "n/a" : String(r.classifierCalls.total));
  return [
    ["".padEnd(labelWidth), ...sets.map((s) => s.name.padStart(colWidth))].join(" "),
    row("cases", (r) => String(r.total)),
    row("precision", (r) => pct(r.precision)),
    row("recall", (r) => pct(r.recall)),
    row("  formula recall", (r) => recall(r.recallByType.formula)),
    row("  graph recall", (r) => recall(r.recallByType.graph)),
    row("  timeline recall", (r) => recall(r.recallByType.timeline)),
    row("false positives", (r) => String(r.falsePositives)),
    row("false negatives", (r) => String(r.falseNegatives)),
    row("subject accuracy", (r) => pct(r.subjectAccuracy)),
    row("visualType accuracy", (r) => pct(r.visualTypeAccuracy)),
    row("mode accuracy", (r) => pct(r.modeAccuracy)),
    row("classifier calls (total)", calls),
    row("classifier calls / case", (r) => (r.classifierCalls === null ? "n/a" : r.classifierCalls.perCase.toFixed(2))),
    row("classifier calls (max/case)", (r) => (r.classifierCalls === null ? "n/a" : String(r.classifierCalls.max))),
  ].join("\n");
}

/** Full trace for one case: every chunk's stage, matched rules, and classifier answer. */
export function formatTrace(testCase: EvalCase, traces: readonly ChunkTrace[], classifierCalls: number): string {
  const lines = [`case ${testCase.id}: expected ${testCase.shouldTrigger ? `${testCase.expectedSubject}/${testCase.expectedVisualType}/${testCase.expectedMode}` : "no trigger"}${testCase.noisyAsr ? " [noisy]" : ""}`];
  for (const [i, text] of testCase.chunks.entries()) {
    lines.push(`chunk ${i}: ${JSON.stringify(text)}`);
    const mine = traces.filter((t) => t.chunk === i);
    if (mine.length === 0) lines.push("  (no trace)");
    for (const t of mine) {
      lines.push(`  stage:   ${t.stage}`);
      lines.push(`  window:  ${JSON.stringify(t.windowText)}`);
      lines.push(`  rules:   ${t.matchedRules.length === 0 ? "(none)" : t.matchedRules.join(", ")}`);
      if (t.classification !== undefined) {
        const c = t.classification;
        lines.push(
          `  verdict: shouldVisualize=${c.shouldVisualize} ${c.subject}/${c.visualType}/${c.modeHint} confidence=${c.confidence.toFixed(2)} keywords=${JSON.stringify(c.keywords)}`,
        );
      }
    }
  }
  lines.push(`classifier calls: ${classifierCalls}`);
  return lines.join("\n");
}

/**
 * Precision and recall per set at each threshold, from recorded classifier confidences only (no
 * API calls). A case counts as triggered when any visualize-worthy answer reached the threshold.
 * Approximate: it ignores cooldown/dedupe changes a different threshold would cause in a real run.
 */
export function formatSweep(sets: readonly { name: string; report: EvalReport }[], thresholds: readonly number[] = SWEEP_THRESHOLDS): string {
  const lines = ["Threshold sweep (from recorded confidences; ignores cooldown effects):"];
  lines.push(["set".padEnd(10), "threshold".padStart(9), "precision".padStart(10), "recall".padStart(8), "TP".padStart(4), "FP".padStart(4), "FN".padStart(4)].join(" "));
  for (const { name, report } of sets) {
    for (const t of thresholds) {
      let tp = 0;
      let fp = 0;
      let fn = 0;
      for (const c of report.candidates) {
        const triggered = c.confidence !== null && c.confidence >= t;
        if (triggered && c.shouldTrigger) tp += 1;
        else if (triggered) fp += 1;
        else if (c.shouldTrigger) fn += 1;
      }
      lines.push(
        [name.padEnd(10), t.toFixed(1).padStart(9), pct(ratio(tp, tp + fp)).padStart(10), pct(ratio(tp, tp + fn)).padStart(8), String(tp).padStart(4), String(fp).padStart(4), String(fn).padStart(4)].join(" "),
      );
    }
  }
  return lines.join("\n");
}
