// Picks each stage's implementation from the config. Every stage has an offline
// fallback, so the server runs with no API keys at all.

import type { Logger } from "pino";
import { parsePreference, selectClassifier } from "../src/detection/classifierFromEnv";
import { createRulesClassifier } from "../src/detection/rulesClassifier";
import { createAnthropicInformationModel, DEFAULT_INFORMATION_MODEL } from "../src/features/pipeline/information/anthropicModel";
import { createHeuristicInformationAgent, createModelInformationAgent } from "../src/features/pipeline/information";
import { createDemoGenerationAgent } from "../src/features/pipeline/generation";
import type { ServerConfig } from "./config";
import type { PipelineDeps } from "./pipelineSession";

export function createPipelineDeps(config: ServerConfig, logger: Logger): PipelineDeps {
  const env = { GEMINI_API_KEY: config.GEMINI_API_KEY, DETECTION_MODEL: config.DETECTION_MODEL };
  const preference = parsePreference(config.DETECTION_CLASSIFIER);
  const choice = selectClassifier(env, preference ?? "auto");
  let classifier = createRulesClassifier();
  let detection = "rules";
  if (preference === null || !choice.ok) {
    logger.warn({ stage: "detection" }, 'DETECTION_CLASSIFIER must be "auto", "rules" or "llm" with GEMINI_API_KEY set; using rules');
  } else {
    classifier = choice.value.classifier;
    detection = choice.value.kind === "llm" ? `gemini (${config.DETECTION_MODEL ?? "default"})` : "rules";
  }

  const heuristic = createHeuristicInformationAgent();
  const information = config.ANTHROPIC_API_KEY
    ? createModelInformationAgent({ model: createAnthropicInformationModel(), fallback: heuristic })
    : heuristic;

  const generation = createDemoGenerationAgent();

  const info = {
    detection,
    information: config.ANTHROPIC_API_KEY ? `claude (${DEFAULT_INFORMATION_MODEL}), heuristic fallback` : "heuristic",
    generation: generation.label,
  };
  logger.info({ pipeline: info }, "pipeline configured");
  return { classifier, information, generation, info, logger };
}
