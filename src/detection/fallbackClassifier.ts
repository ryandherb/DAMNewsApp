// Wraps a primary classifier (the LLM) with a fallback (rules) so detection keeps working when
// the primary fails, e.g. when Gemini rate-limits us (HTTP 429) mid-lecture. Without this the LLM
// fails closed and the student sees nothing until the quota resets.
//
// After a rate limit the primary is skipped for `rateLimitCooldownMs`, so we don't pay retry
// latency on every chunk while the quota is exhausted.

import type { Classifier, ClassifierError } from "./classifier";

export interface FallbackClassifierOptions {
  /** How long to skip the primary after it reports a rate limit. Default 30 s. */
  rateLimitCooldownMs?: number;
  /** Injectable clock for tests. */
  now?: () => number;
  /** Called once per fallback, with the primary's error (never transcript text). */
  onFallback?: (error: ClassifierError | { kind: "rate-limited"; message: string }) => void;
}

const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 30_000;

export const isRateLimit = (error: ClassifierError): boolean => error.kind === "api" && /\b429\b/.test(error.message);

export function createFallbackClassifier(
  primary: Classifier,
  fallback: Classifier,
  options: FallbackClassifierOptions = {},
): Classifier {
  const cooldownMs = options.rateLimitCooldownMs ?? DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  const now = options.now ?? Date.now;
  let primaryBlockedUntil = 0;

  const notify: NonNullable<FallbackClassifierOptions["onFallback"]> = (error) => {
    try {
      options.onFallback?.(error);
    } catch {
      // A throwing hook must not break classification.
    }
  };

  return {
    async classify(input, signal) {
      if (now() < primaryBlockedUntil) {
        notify({ kind: "rate-limited", message: "primary skipped during rate-limit cooldown" });
        return fallback.classify(input, signal);
      }
      const result = await primary.classify(input, signal);
      // Success, or the session ended: nothing to fall back for.
      if (result.ok || result.error.kind === "aborted" || signal.aborted) return result;
      if (isRateLimit(result.error)) primaryBlockedUntil = now() + cooldownMs;
      notify(result.error);
      return fallback.classify(input, signal);
    },
  };
}
