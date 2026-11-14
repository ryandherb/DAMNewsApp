import { ModelOutputError, type GenerationModel } from "./modelAgent";

// SERVER ONLY. Gemini REST over plain fetch (no SDK), the same setup as the Detection
// Agent's src/detection/llmClassifier.ts. Needs GEMINI_API_KEY, so never import this
// from Front End code: the browser bundle must not contain credentials.
//
// Throws on every failure with a fixed message (never transcript or response text);
// createModelGenerationAgent turns throws into typed results.

/** Same small, fast model Detection defaults to. Override with GENERATION_MODEL. */
export const DEFAULT_GENERATION_MODEL = "gemini-3.5-flash-lite";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_OUTPUT_TOKENS = 2048;
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 300;

/** One record per API call. Never holds transcript text. */
export interface GenerationUsageRecord {
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface GeminiGenerationModelOptions {
  apiKey: string;
  model?: string;
  /** Test seam. Defaults to the global fetch. */
  fetch?: typeof fetch;
  /** Called after every API call that returned a usable HTTP response. */
  onUsage?: (record: GenerationUsageRecord) => void;
}

interface GeminiResponse {
  candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

const isTransientStatus = (s: number): boolean => s === 408 || s === 429 || s >= 500;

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

export function createGeminiGenerationModel(options: GeminiGenerationModelOptions): GenerationModel {
  const model = options.model || DEFAULT_GENERATION_MODEL;
  const doFetch = options.fetch ?? fetch;
  const url = `${ENDPOINT}/${encodeURIComponent(model)}:generateContent`;

  return {
    async generate({ system, user, responseSchema }, signal) {
      if (options.apiKey === "") throw new Error("GEMINI_API_KEY is not set");
      const body = JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          responseMimeType: "application/json",
          responseJsonSchema: responseSchema,
        },
      });

      const started = Date.now();
      let res: Response | undefined;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        signal.throwIfAborted();
        try {
          res = await doFetch(url, {
            method: "POST",
            // Key in a header, not the URL, so it never lands in access logs.
            headers: { "content-type": "application/json", "x-goog-api-key": options.apiKey },
            body,
            signal,
          });
        } catch {
          signal.throwIfAborted();
          if (attempt < MAX_RETRIES) {
            await delay(RETRY_DELAY_MS, signal);
            continue;
          }
          throw new Error("network error");
        }
        if (!res.ok && isTransientStatus(res.status) && attempt < MAX_RETRIES) {
          await delay(RETRY_DELAY_MS, signal);
          continue;
        }
        break;
      }
      if (res === undefined) throw new Error("no response");
      if (!res.ok) throw new Error(`API error ${res.status}`);

      let data: GeminiResponse;
      try {
        data = (await res.json()) as GeminiResponse;
      } catch {
        throw new Error("response was not JSON");
      }
      try {
        options.onUsage?.({
          model,
          inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: (data.usageMetadata?.candidatesTokenCount ?? 0) + (data.usageMetadata?.thoughtsTokenCount ?? 0),
          latencyMs: Date.now() - started,
        });
      } catch {
        // A throwing usage hook must not break generation.
      }

      const candidate = data.candidates?.[0];
      if (data.promptFeedback?.blockReason !== undefined || candidate?.finishReason === "SAFETY") {
        throw new ModelOutputError("model declined the request");
      }
      if (candidate?.finishReason === "MAX_TOKENS") throw new ModelOutputError("response truncated");
      const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("");
      if (text === undefined || text === "") throw new ModelOutputError("no text in response");
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new ModelOutputError("response was not JSON");
      }
    },
  };
}
