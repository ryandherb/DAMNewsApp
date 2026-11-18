import { z } from "zod";
import { err, ok, type Result } from "../result";
import { getTemplate } from "../templates/catalog";
import type { TemplateId } from "../templates/schema";
import { buildSystemPrompt, buildUserMessage } from "./prompt.v1";
import type { GenerationAgent, GenerationError } from "./types";

// Model-backed Generation Agent. Provider-agnostic: the transport (Gemini today) sits
// behind `GenerationModel`, so tests use a fake and no network.
//
// This agent only checks the reply's envelope. The payload stays `unknown` and the
// session runs `validateTemplatePayload` on it (both layers, one repair retry), so
// there is exactly one place where payloads are validated.

/** JSON Schema (a subset Gemini's structured output accepts) for the model's reply. */
export type JsonSchema = Record<string, unknown>;

/**
 * Provider seam. Returns the model's parsed JSON as `unknown`. Throw on transport
 * errors, refusals and truncation; the agent maps them to typed results.
 */
/**
 * Thrown by a transport when the model answered but the answer is unusable (refused,
 * truncated, not JSON). Mapped to `invalid-output`; any other throw is
 * `model-unavailable`. Messages are fixed strings, never model or transcript text.
 */
export class ModelOutputError extends Error {
  override name = "ModelOutputError";
}

export interface GenerationModel {
  generate(input: { system: string; user: string; responseSchema: JsonSchema }, signal: AbortSignal): Promise<unknown>;
}

export interface ModelGenerationAgentOptions {
  model: GenerationModel;
  /** For logs and the status line, e.g. "gemini (gemini-3.5-flash-lite)". */
  label: string;
  /** Per call. Filling coordinates takes longer than classifying; logged per stage. */
  timeoutMs?: number;
}

export const DEFAULT_GENERATION_TIMEOUT_MS = 8000;

/** What the model must answer: the payload, or an explicit "not enough to draw". */
const EnvelopeSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok"), payload: z.record(z.string(), z.unknown()) }),
  z.object({ status: z.literal("insufficient") }),
]);

export function createModelGenerationAgent(options: ModelGenerationAgentOptions): GenerationAgent {
  const { model, label } = options;
  // Gemini usually answers in about 1 s but often takes 2.5–4 s on a slow network or a
  // first request. A late figure beats none, so the cap is generous; latency is logged.
  const timeoutMs = options.timeoutMs ?? DEFAULT_GENERATION_TIMEOUT_MS;

  return {
    label,
    async generate(input, signal) {
      if (signal.aborted) return err({ kind: "aborted" });
      const { templateId } = input.decision;
      const request = {
        system: buildSystemPrompt(templateId),
        user: buildUserMessage(input),
        responseSchema: responseSchemaFor(templateId),
      };

      const call = await callWithTimeout(model, request, signal, timeoutMs);
      if (!call.ok) return call;
      const envelope = EnvelopeSchema.safeParse(call.value);
      if (!envelope.success) return err({ kind: "invalid-output" });
      if (envelope.data.status === "insufficient") return err({ kind: "insufficient-content" });
      return ok({ payload: envelope.data.payload, generator: "model" });
    },
  };
}

async function callWithTimeout(
  model: GenerationModel,
  request: Parameters<GenerationModel["generate"]>[0],
  sessionSignal: AbortSignal,
  timeoutMs: number,
): Promise<Result<unknown, GenerationError>> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([sessionSignal, timeout]);
  try {
    return ok(await model.generate(request, signal));
  } catch (error) {
    // Error details may echo request content, so they are not surfaced or logged here.
    if (sessionSignal.aborted) return err({ kind: "aborted" });
    if (error instanceof ModelOutputError) return err({ kind: "invalid-output" });
    return err({ kind: "model-unavailable", reason: timeout.aborted ? "timeout" : "error" });
  }
}

const cache = new Map<TemplateId, JsonSchema>();

/**
 * The reply schema for a template, derived from its zod payload schema so the zod
 * schema stays the single source of truth. `payload` is optional so the model can
 * answer `{"status": "insufficient"}`.
 */
export function responseSchemaFor(templateId: TemplateId): JsonSchema {
  let schema = cache.get(templateId);
  if (!schema) {
    const payload = toGeminiSchema(z.toJSONSchema(getTemplate(templateId).payloadSchema, { io: "input" }));
    schema = {
      type: "object",
      properties: { status: { type: "string", enum: ["ok", "insufficient"] }, payload },
      required: ["status"],
    };
    cache.set(templateId, schema);
  }
  return schema;
}

// Keywords sent to Gemini's responseJsonSchema. Length bounds (string and array) and
// defaults are dropped: nested array limits make Gemini reject econ.graph with "too many
// states". zod enforces every bound afterwards in validateTemplatePayload.
const KEPT_KEYWORDS = new Set(["type", "properties", "required", "items", "enum", "minimum", "maximum", "description", "anyOf"]);

/** Strips a JSON Schema down to the subset Gemini's structured output accepts. */
export function toGeminiSchema(schema: unknown): JsonSchema {
  if (typeof schema !== "object" || schema === null || Array.isArray(schema)) return {};
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (!KEPT_KEYWORDS.has(key)) continue;
    if (key === "properties" && typeof value === "object" && value !== null) {
      out[key] = Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, toGeminiSchema(sub)]));
    } else if (key === "items") {
      out[key] = toGeminiSchema(value);
    } else if (key === "anyOf" && Array.isArray(value)) {
      out[key] = value.map(toGeminiSchema);
    } else {
      out[key] = value;
    }
  }
  return out;
}
