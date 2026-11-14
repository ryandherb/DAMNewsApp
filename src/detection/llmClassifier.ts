// LLM-backed classifier using the Gemini REST API over plain fetch (no SDK dependency).
// Server-side only: it needs GEMINI_API_KEY. The model has no tools; it only emits JSON matching
// the output schema, which we then validate again with zod. Every failure is a typed error
// result (fail closed); transcript text never appears in errors or logs.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { classifierOutputSchema, type Classifier, type ClassifierError, type ClassifierErrorKind, type ClassifierInput, type Result } from "./classifier";
import { modeHintSchema, subjectSchema, visualTypeSchema } from "./contracts";

/** A small, fast Gemini model. Override with DETECTION_MODEL. */
export const DEFAULT_LLM_MODEL = "gemini-3.5-flash-lite";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_OUTPUT_TOKENS = 256;
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 400;

/** One record per API call. Never holds transcript text. */
export interface LlmUsageRecord {
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface LlmClassifierOptions {
  /** Defaults to process.env.GEMINI_API_KEY. */
  apiKey?: string;
  model?: string;
  /** Test seam. Defaults to the global fetch. */
  fetch?: typeof fetch;
  /** Called after every API call that returned a usable HTTP response. */
  onUsage?: (record: LlmUsageRecord) => void;
}

const promptPath = (): string => fileURLToPath(new URL("./prompts/classify.v3.md", import.meta.url).href);

/** Short content hash of the prompt file; part of the eval cache key. */
export function promptVersion(): string {
  return createHash("sha256").update(readFileSync(promptPath(), "utf8")).digest("hex").slice(0, 12);
}

// Gemini's responseSchema is an OpenAPI subset (no additionalProperties; nullable instead of type arrays).
const RESPONSE_SCHEMA = {
  type: "OBJECT",
  required: ["shouldVisualize", "subject", "visualType", "modeHint", "confidence", "keywords"],
  properties: {
    shouldVisualize: { type: "BOOLEAN" },
    subject: { type: "STRING", enum: [...subjectSchema.options] },
    visualType: { type: "STRING", enum: [...visualTypeSchema.options] },
    modeHint: { type: "STRING", enum: [...modeHintSchema.options] },
    confidence: { type: "NUMBER" },
    followsSignalId: { type: "STRING", nullable: true },
    // Verbatim phrases covering the whole expression; the agent drops any not found in the window.
    keywords: { type: "ARRAY", items: { type: "STRING" }, maxItems: 6 },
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

const fail = (kind: ClassifierErrorKind, message: string): Result<never, ClassifierError> => ({ ok: false, error: { kind, message } });

const isTransientStatus = (s: number): boolean => s === 408 || s === 429 || s >= 500;

interface GeminiResponse {
  candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

const delay = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });

export function createLlmClassifier(options: LlmClassifierOptions = {}): Classifier {
  // Prompt lives in a versioned file, not an inline string.
  const system = readFileSync(promptPath(), "utf8");
  const model = options.model || DEFAULT_LLM_MODEL;
  const doFetch = options.fetch ?? fetch;

  return {
    async classify(input, signal) {
      const apiKey = options.apiKey ?? process.env["GEMINI_API_KEY"] ?? "";
      if (apiKey === "") return fail("api", "GEMINI_API_KEY is not set");
      const body = JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: renderUserMessage(input) }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      });

      let res: Response | undefined;
      const started = Date.now();
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        if (signal.aborted) return fail("aborted", "request aborted");
        try {
          res = await doFetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
            body,
            signal,
          });
        } catch (err) {
          if (signal.aborted) return fail("aborted", "request aborted");
          if (attempt < MAX_RETRIES) {
            await delay(RETRY_DELAY_MS, signal);
            continue;
          }
          return fail("unexpected", err instanceof Error ? err.name : "network error");
        }
        if (!res.ok && isTransientStatus(res.status) && attempt < MAX_RETRIES) {
          await delay(RETRY_DELAY_MS, signal);
          continue;
        }
        break;
      }
      if (res === undefined) return fail("unexpected", "no response");
      if (!res.ok) return fail("api", `API error ${res.status}`);

      let data: GeminiResponse;
      try {
        data = (await res.json()) as GeminiResponse;
      } catch {
        return fail("invalid-output", "response was not JSON");
      }
      try {
        options.onUsage?.({
          model,
          inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: (data.usageMetadata?.candidatesTokenCount ?? 0) + (data.usageMetadata?.thoughtsTokenCount ?? 0),
          latencyMs: Date.now() - started,
        });
      } catch {
        // A throwing usage hook must not break classification.
      }

      const candidate = data.candidates?.[0];
      if (data.promptFeedback?.blockReason !== undefined || candidate?.finishReason === "SAFETY") {
        return fail("refusal", "model declined the request");
      }
      if (candidate?.finishReason === "MAX_TOKENS") return fail("invalid-output", "response truncated");
      const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("");
      if (text === undefined || text === "") return fail("invalid-output", "no text in response");
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return fail("invalid-output", "response was not JSON");
      }
      const parsed = classifierOutputSchema.safeParse(json);
      if (!parsed.success) {
        const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
        return fail("invalid-output", `schema mismatch: ${fields}`);
      }
      return { ok: true, value: parsed.data };
    },
  };
}
