import type { Result } from "../result";
import type { InformationContext, InformationDecision } from "../information/types";

// Generation Agent contract (docs/pipeline-handoff.md §2). Upstream: the Information
// Agent's decision plus the same context. Downstream: `validateTemplatePayload`,
// which the caller runs on every payload before anything reaches the Front End.

export interface GenerationInput {
  decision: InformationDecision;
  /** Same context the Information Agent saw. Ephemeral: never log or persist it. */
  context: InformationContext;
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
  | { kind: "model-unavailable"; reason: "timeout" | "error" }
  | { kind: "aborted" };

export interface GenerationAgent {
  /** Short label for logs and the status line, e.g. "demo" or "claude-haiku-5-5". */
  readonly label: string;
  generate(input: GenerationInput, signal: AbortSignal): Promise<Result<GenerationOutput, GenerationError>>;
}
