// Shared helpers for server tests (not loaded by the running server).

import pino from "pino";
import { createRulesClassifier } from "../src/detection/rulesClassifier";
import { createHeuristicInformationAgent } from "../src/features/pipeline/information";
import { createDemoGenerationAgent } from "../src/features/pipeline/generation";
import type { PipelineDeps } from "./pipelineSession";

/** A logger whose output lines are kept, so tests can assert nothing sensitive is logged. */
export function captureLogger() {
  const lines: string[] = [];
  const logger = pino({ level: "debug" }, { write: (line: string) => void lines.push(line) });
  return { logger, lines };
}

/** The real offline pipeline: rules Detection, heuristic Information, demo Generation. */
export function offlineDeps(overrides: Partial<PipelineDeps> = {}) {
  const { logger, lines } = captureLogger();
  const deps: PipelineDeps = {
    classifier: createRulesClassifier(),
    information: createHeuristicInformationAgent(),
    generation: createDemoGenerationAgent(),
    info: { detection: "rules", information: "heuristic", generation: "demo placeholder" },
    logger,
    ...overrides,
  };
  return { deps, lines };
}

/** A spoken econ explanation the offline pipeline turns into one econ.graph visual. */
export const ECON_LINES = [
  "let's look at the market for coffee",
  "if demand increases the demand curve shifts right",
  "and the equilibrium price rises",
];

export function econSegments(prefix = "seg") {
  return ECON_LINES.map((text, i) => ({
    type: "transcript.segment" as const,
    id: `${prefix}-${i}`,
    text,
    startMs: i * 3000,
    endMs: i * 3000 + 3000,
  }));
}
