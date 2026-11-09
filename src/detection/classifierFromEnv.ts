// Picks the classifier for the demos. Server-side only (the LLM path reads ANTHROPIC_API_KEY).

import type { Classifier, Result } from "./classifier";
import { createLlmClassifier, DEFAULT_LLM_MODEL } from "./llmClassifier";
import { createRulesClassifier } from "./rulesClassifier";

export type ClassifierPreference = "auto" | "rules" | "llm";

export interface ClassifierChoice {
  classifier: Classifier;
  kind: "llm" | "rules";
  /** One line to show at startup. */
  description: string;
}

export function parsePreference(value: string | undefined): ClassifierPreference | null {
  if (value === undefined || value === "") return "auto";
  return value === "auto" || value === "rules" || value === "llm" ? value : null;
}

export function selectClassifier(
  env: Readonly<Record<string, string | undefined>>,
  preference: ClassifierPreference,
): Result<ClassifierChoice, string> {
  const hasKey = (env["ANTHROPIC_API_KEY"] ?? "") !== "";
  if (preference === "rules") {
    return { ok: true, value: { classifier: createRulesClassifier(), kind: "rules", description: "Classifier: rules (requested; offline, no network calls)" } };
  }
  if (!hasKey) {
    if (preference === "llm") return { ok: false, error: "--classifier=llm needs ANTHROPIC_API_KEY, which is not set" };
    return {
      ok: true,
      value: {
        classifier: createRulesClassifier(),
        kind: "rules",
        description: "Classifier: rules (ANTHROPIC_API_KEY is not set, so using the offline rules fallback; no network calls)",
      },
    };
  }
  const model = env["DETECTION_MODEL"] || DEFAULT_LLM_MODEL;
  return {
    ok: true,
    value: {
      classifier: createLlmClassifier({ model }),
      kind: "llm",
      description: `Classifier: LLM (${model}). Transcript text is sent to the Anthropic API. Use --classifier=rules to stay offline.`,
    },
  };
}
