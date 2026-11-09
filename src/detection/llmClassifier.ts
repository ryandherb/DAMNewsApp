// LLM-backed classifier (server-side only: it needs an API key). The model has no tools; it only
// emits JSON matching the output schema, which we then validate again with zod.

import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { classifierOutputSchema, type Classifier, type ClassifierInput } from "./classifier";
import { modeHintSchema, subjectSchema, visualTypeSchema } from "./contracts";

export const DEFAULT_LLM_MODEL = "claude-haiku-5-5";

/** The slice of the SDK client we use, so tests can pass a fake. */
export interface LlmClient {
  messages: {
    create(params: Anthropic.MessageCreateParamsNonStreaming, options?: { signal?: AbortSignal; maxRetries?: number }): Promise<Anthropic.Message>;
  };
}

export interface LlmClassifierOptions {
  client?: LlmClient;
  model?: string;
}

const OUTPUT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["shouldVisualize", "subject", "visualType", "modeHint", "confidence", "keywords", "followsSignalId"],
  properties: {
    shouldVisualize: { type: "boolean" },
    subject: { type: "string", enum: [...subjectSchema.options] },
    visualType: { type: "string", enum: [...visualTypeSchema.options] },
    modeHint: { type: "string", enum: [...modeHintSchema.options] },
    confidence: { type: "number" },
    keywords: { type: "array", items: { type: "string" } },
    followsSignalId: { type: ["string", "null"] },
  },
} as const;

function renderUserMessage(input: ClassifierInput): string {
  const recent = input.recentSignals.map((s) => `${s.id} ${s.subject}/${s.visualType}`).join("\n");
  return [
    `<recent_signals>\n${recent}\n</recent_signals>`,
    `<prefilter_reasons>${input.reasons.join(", ")}</prefilter_reasons>`,
    `<window>\n${input.windowText}\n</window>`,
    `<latest>\n${input.latestText}\n</latest>`,
  ].join("\n");
}

export function createLlmClassifier(options: LlmClassifierOptions = {}): Classifier {
  // Prompt lives in a versioned file, not an inline string.
  const system = readFileSync(fileURLToPath(new URL("./prompts/classify.v1.md", import.meta.url).href), "utf8");
  const client: LlmClient = options.client ?? new Anthropic();
  const model = options.model ?? DEFAULT_LLM_MODEL;

  return {
    async classify(input, signal) {
      let response: Anthropic.Message;
      try {
        // No temperature: current models reject non-default sampling; low effort keeps it fast.
        response = await client.messages.create(
          {
            model,
            max_tokens: 2048,
            system,
            messages: [{ role: "user", content: renderUserMessage(input) }],
            output_config: { effort: "low", format: { type: "json_schema", schema: OUTPUT_JSON_SCHEMA } },
          },
          { signal, maxRetries: 1 },
        );
      } catch (err) {
        if (signal.aborted) return { ok: false, error: { kind: "aborted", message: "request aborted" } };
        if (err instanceof Anthropic.APIError) {
          return { ok: false, error: { kind: "api", message: `API error ${err.status ?? "(network)"}` } };
        }
        return { ok: false, error: { kind: "unexpected", message: err instanceof Error ? err.name : "unknown error" } };
      }

      if (response.stop_reason === "refusal") {
        return { ok: false, error: { kind: "refusal", message: "model declined the request" } };
      }
      if (response.stop_reason === "max_tokens") {
        return { ok: false, error: { kind: "invalid-output", message: "response truncated" } };
      }
      const text = response.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
      if (text === undefined) return { ok: false, error: { kind: "invalid-output", message: "no text block" } };
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return { ok: false, error: { kind: "invalid-output", message: "response was not JSON" } };
      }
      const parsed = classifierOutputSchema.safeParse(json);
      if (!parsed.success) {
        const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
        return { ok: false, error: { kind: "invalid-output", message: `schema mismatch: ${fields}` } };
      }
      return { ok: true, value: parsed.data };
    },
  };
}
