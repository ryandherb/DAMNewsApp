// Server configuration from environment variables, validated once at startup.
// Secrets stay in the environment (Render dashboard, or a local .env); never in code.

import { z } from "zod";

const optionalString = z.preprocess((v) => (v === "" ? undefined : v), z.string().optional());

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(8787),
  HOST: z.string().default("0.0.0.0"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  /** Built client to serve. Missing in dev (Vite serves the client), which is fine. */
  STATIC_DIR: z.string().default("dist"),
  /**
   * Comma-separated origins allowed to open the socket, e.g. "https://app.example.com".
   * A page served by this same server is always allowed.
   */
  ALLOWED_ORIGINS: optionalString.transform((v) =>
    (v ?? "").split(",").map((s) => s.trim()).filter((s) => s !== ""),
  ),
  /** Read the client IP from X-Forwarded-For. Set on Render (it sits behind a proxy). */
  TRUST_PROXY: z.preprocess((v) => v === "true" || v === "1", z.boolean()),
  ANTHROPIC_API_KEY: optionalString,
  GEMINI_API_KEY: optionalString,
  DETECTION_CLASSIFIER: optionalString,
  DETECTION_MODEL: optionalString,
  /** Gemini model for the Generation Agent (uses GEMINI_API_KEY). Defaults to gemini-3.5-flash-lite. */
  GENERATION_MODEL: optionalString,
  /** Database for saving lectures. Both this and a secret key are needed; without them nothing is saved. */
  SUPABASE_URL: optionalString,
  /** Supabase secret (service_role) key. Server only: never ship to the browser. */
  SUPABASE_SECRET_KEY: optionalString,
  /** Older name for the same key, still accepted. */
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  /** Per-call Generation Agent timeout in ms, 1000–60000. Defaults to 10 000. */
  GENERATION_TIMEOUT_MS: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(1000).max(60_000).optional(),
  ),
});

export type ServerConfig = z.infer<typeof EnvSchema>;

export function loadConfig(
  env: Readonly<Record<string, string | undefined>>,
): { ok: true; value: ServerConfig } | { ok: false; error: string } {
  const parsed = EnvSchema.safeParse(env);
  if (parsed.success) return { ok: true, value: parsed.data };
  // Names only: never echo values, which may be secrets.
  return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}
