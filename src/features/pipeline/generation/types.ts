import type { Result } from "../result";
import type { InformationContext, InformationDecision } from "../information/types";
import type { FilledTemplate } from "../templates/schema";

// Generation Agent contract (docs/pipeline-handoff.md §2). Upstream: the Information
// Agent's decision plus the same context. Downstream: `validateTemplatePayload`,
// which the caller runs on every payload before anything reaches the Front End.

export interface GenerationInput {
  decision: InformationDecision;
  /** Same context the Information Agent saw. Ephemeral: never log or persist it. */
  context: InformationContext;
  /**
   * On `target.action === "update"`: the visual's current, validated content. The
   * agent returns the whole updated payload, not just what changed.
   */
  existing?: FilledTemplate;
  /** Set on the single repair retry: what validation rejected last time. */
  repair?: { issues: string[] };
}

export interface GenerationOutput {
  /** Untrusted until `validateTemplatePayload(decision.templateId, payload)` passes. */
  payload: unknown;
  /** "demo" when the payload is a fixed placeholder rather than generated content. */
  generator: "model" | "demo";
}

export type GenerationError =
  /** The transcript doesn't say enough to fill the template; emit nothing rather than guess. */
  | { kind: "insufficient-content" }
  /** The model's reply wasn't the expected JSON envelope (or it declined). */
  | { kind: "invalid-output" }
  | { kind: "model-unavailable"; reason: "timeout" | "error" }
  | { kind: "aborted" };

export interface GenerationAgent {
  /** Short label for logs and the status line, e.g. "demo" or "gemini (gemini-3.5-flash-lite)". */
  readonly label: string;
  generate(input: GenerationInput, signal: AbortSignal): Promise<Result<GenerationOutput, GenerationError>>;
}
