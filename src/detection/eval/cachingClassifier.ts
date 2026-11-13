// Disk cache for live classifier responses, so re-running the eval only calls the API for new
// inputs. Key = prompt version + model + window text (+ prior signal kinds, which change the
// prompt). Only successful, schema-valid answers are cached; errors are always retried.
// Cache files hold transcript text only as a hash, never as plaintext.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { classifierOutputSchema, type Classifier, type ClassifierInput } from "../classifier";

export const defaultCacheDir = (): string => fileURLToPath(new URL("../.eval-cache/", import.meta.url));

export interface CachingClassifierOptions {
  inner: Classifier;
  promptVersion: string;
  model: string;
  dir: string;
}

export function cacheKey(promptVersion: string, model: string, input: ClassifierInput): string {
  const signals = input.recentSignals.map((s) => `${s.subject}/${s.visualType}`);
  return createHash("sha256").update(JSON.stringify([promptVersion, model, input.windowText, signals])).digest("hex");
}

export function createCachingClassifier(options: CachingClassifierOptions): Classifier {
  const { inner, promptVersion, model, dir } = options;
  return {
    async classify(input, signal) {
      const file = join(dir, `${cacheKey(promptVersion, model, input)}.json`);
      try {
        const parsed = classifierOutputSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
        if (parsed.success) return { ok: true, value: parsed.data };
      } catch {
        // Missing or unreadable entry: fall through to a live call.
      }
      const result = await inner.classify(input, signal);
      if (result.ok) {
        try {
          mkdirSync(dir, { recursive: true });
          writeFileSync(file, JSON.stringify(result.value));
        } catch {
          // A cache write failure must not fail the eval.
        }
      }
      return result;
    },
  };
}
