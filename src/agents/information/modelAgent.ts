import { z } from "zod";
import { getTemplate } from "../../templates/catalog";
import { ModeSchema, TemplateIdSchema } from "../../templates/schema";
import { err, ok, type Result } from "../result";
import { buildSystemPrompt, buildUserMessage } from "./prompt.v1";
import { sourceSpan } from "./shared";
import {
  DEFAULT_MIN_CONFIDENCE,
  type InformationAgent,
  type InformationContext,
  type InformationDecision,
  type InformationError,
} from "./types";

/**
 * What the model must return. Kept flat and constraint-light so it maps cleanly
 * onto structured-output JSON schema; bounds are enforced after parsing.
 */
export const ModelOutputSchema = z.object({
  templateId: z.union([TemplateIdSchema, z.literal("none")]),
  mode: ModeSchema,
  action: z.enum(["create", "update"]),
  updateVisualId: z.string().nullable(),
  title: z.string(),
  confidence: z.number(),
});
export type ModelOutput = z.infer<typeof ModelOutputSchema>;

/**
 * Provider seam. Returns the model's parsed JSON as `unknown`; this module does all
 * validation. Throw on transport errors; the agent maps them to typed results.
 */
export interface InformationModel {
  classify(
    input: { system: string; user: string; repairNote?: string },
    signal: AbortSignal,
  ): Promise<unknown>;
}

export interface ModelAgentOptions {
  model: InformationModel;
  /** Used when the model times out or errors (not when its output is invalid). */
  fallback?: InformationAgent;
  /** CLAUDE.md budget: extraction ≤ 1.5 s; classification is one part of that. */
  timeoutMs?: number;
  minConfidence?: number;
}

export function createModelInformationAgent(options: ModelAgentOptions): InformationAgent {
  const { model, fallback } = options;
  const timeoutMs = options.timeoutMs ?? 1200;
  const minConfidence = options.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
  const system = buildSystemPrompt();

  return {
    async classify(ctx, signal) {
      if (signal.aborted) return err({ kind: "aborted" });
      const user = buildUserMessage(ctx);

      let repairNote: string | undefined;
      // One normal attempt plus at most one repair retry, then drop.
      for (let attempt = 0; attempt < 2; attempt++) {
        const call = await callWithTimeout(model, { system, user, repairNote }, signal, timeoutMs);
        if (!call.ok) {
          if (call.error.kind === "aborted" || !fallback) return call;
          return fallback.classify(ctx, signal);
        }
        const checked = interpret(call.value, ctx, minConfidence);
        if (checked.ok || checked.error.kind !== "invalid-output") return checked;
        repairNote = `Your previous answer was rejected: ${checked.error.issues.join("; ")}. Answer again following the rules.`;
        if (attempt === 1) return checked;
      }
      return err({ kind: "invalid-output", issues: ["unreachable"] });
    },
  };
}

async function callWithTimeout(
  model: InformationModel,
  input: { system: string; user: string; repairNote?: string | undefined },
  sessionSignal: AbortSignal,
  timeoutMs: number,
): Promise<Result<unknown, InformationError>> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([sessionSignal, timeout]);
  try {
    const { repairNote, ...rest } = input;
    return ok(await model.classify(repairNote ? { ...rest, repairNote } : rest, signal));
  } catch {
    // Error details may echo request content, so they are not surfaced or logged here.
    if (sessionSignal.aborted) return err({ kind: "aborted" });
    return err({ kind: "model-unavailable", reason: timeout.aborted ? "timeout" : "error" });
  }
}

/** Structural + semantic checks on the model's answer against the catalog and context. */
export function interpret(
  raw: unknown,
  ctx: InformationContext,
  minConfidence: number,
): Result<InformationDecision, InformationError> {
  const parsed = ModelOutputSchema.safeParse(raw);
  if (!parsed.success) {
    return err({
      kind: "invalid-output",
      issues: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    });
  }
  const out = parsed.data;
  if (out.templateId === "none") return err({ kind: "no-template" });

  const issues: string[] = [];
  const template = getTemplate(out.templateId);
  if (!template.modes.includes(out.mode)) {
    issues.push(`mode "${out.mode}" is not allowed for ${template.id}`);
  }
  if (!Number.isFinite(out.confidence) || out.confidence < 0 || out.confidence > 1) {
    issues.push("confidence must be between 0 and 1");
  }
  const title = out.title.trim();
  if (title.length === 0 || title.length > 80) issues.push("title must be 1–80 characters");

  let target: InformationDecision["target"] = { action: "create" };
  if (out.action === "update") {
    const existing = ctx.currentVisuals.find((v) => v.id === out.updateVisualId);
    if (!existing) issues.push("updateVisualId must be an id from current_visuals");
    else if (existing.templateId !== out.templateId) {
      issues.push("can only update a visual that uses the same template");
    } else target = { action: "update", visualId: existing.id };
  }
  if (issues.length > 0) return err({ kind: "invalid-output", issues });

  if (out.confidence < minConfidence) return err({ kind: "low-confidence", confidence: out.confidence });

  return ok({
    subject: template.subject,
    templateId: template.id,
    mode: out.mode,
    target,
    title,
    confidence: out.confidence,
    sourceSpan: sourceSpan(ctx.segments),
    source: "model",
  });
}
