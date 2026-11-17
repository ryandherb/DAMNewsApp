import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type AppSupabaseClient = SupabaseClient<Database>;

let cached: AppSupabaseClient | null | undefined;

/**
 * The browser's Supabase client, or null when VITE_SUPABASE_URL or
 * VITE_SUPABASE_ANON_KEY isn't set (sign-in is then off; see RequireAuth).
 *
 * Uses only the public anon (publishable) key. Row-level security limits it to the
 * signed-in user's own rows. The secret key never belongs in the browser.
 */
export function getSupabase(): AppSupabaseClient | null {
  if (cached !== undefined) return cached;
  const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? "";
  cached = url !== "" && anonKey !== "" ? createClient<Database>(url, anonKey) : null;
  return cached;
}
