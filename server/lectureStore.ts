// Saving lectures and their visuals to the database. Only the backend may write
// lecture_sessions and visuals (row-level security; see supabase/migrations), so
// this uses the secret (service_role) key and must never run in the browser.
//
// Saved: the lecture row and each validated visual. Never saved: transcript text or
// audio (CLAUDE.md, "Privacy and security"). Logs carry ids and outcomes only.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../src/features/db/database.types";
import type { LiveVisual } from "../src/features/protocol";

export type StoreResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

export interface LectureStore {
  /** The user id behind a Supabase access token, or an error if it isn't valid. */
  verifyUser(token: string): Promise<StoreResult<string>>;
  /** Whether this class exists and belongs to the user. */
  ownsClass(userId: string, classId: string): Promise<StoreResult<boolean>>;
  /** The free-tier check (can_start_session). */
  canStart(userId: string): Promise<StoreResult<boolean>>;
  /** Creates the lecture row; a reconnect with the same id is a no-op. */
  startLecture(input: { sessionId: string; userId: string; classId: string; consentAt: string }): Promise<StoreResult>;
  /** Inserts or updates one visual (dynamic visuals change in place). */
  saveVisual(input: { sessionId: string; userId: string; visual: LiveVisual }): Promise<StoreResult>;
  /** Marks the lecture complete. */
  endLecture(input: { sessionId: string; endedAt: string; durationMs: number }): Promise<StoreResult>;
}

/** Server visual ids are "vis-<uuid>"; the database row id is the uuid. */
export function visualRowId(visualId: string): string | null {
  const match = /^vis-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(visualId);
  return match?.[1] ?? null;
}

/** The visuals row for one validated visual. */
export function visualRow(sessionId: string, userId: string, templateRowId: string, visual: LiveVisual, rowId: string) {
  return {
    id: rowId,
    session_id: sessionId,
    user_id: userId,
    template_id: templateRowId,
    mode: visual.mode,
    // Same rule as the column check: trimmed, 1–80 characters.
    title: visual.title.trim().slice(0, 80) || "Visual",
    payload: visual.filled.payload as Database["public"]["Tables"]["visuals"]["Insert"]["payload"],
    confidence: visual.confidence,
    source_start_ms: Math.round(visual.sourceSpan.startMs),
    source_end_ms: Math.max(Math.round(visual.sourceSpan.endMs), Math.round(visual.sourceSpan.startMs)),
    // "model" or "demo": kept so a saved placeholder is still labelled as one.
    model_version: visual.generator,
  };
}

export function createSupabaseLectureStore(url: string, secretKey: string): LectureStore {
  const db: SupabaseClient<Database> = createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Template keys ("econ.graph") resolve to the active version's row id.
  const templateIds = new Map<string, string>();

  async function templateRowId(key: string): Promise<StoreResult<string>> {
    const cached = templateIds.get(key);
    if (cached) return { ok: true, value: cached };
    const { data, error } = await db.from("templates").select("id").eq("key", key).eq("is_active", true).maybeSingle();
    if (error) return { ok: false, error: "template lookup failed" };
    if (!data) return { ok: false, error: `no active template ${key}` };
    templateIds.set(key, data.id);
    return { ok: true, value: data.id };
  }

  return {
    async verifyUser(token) {
      const { data, error } = await db.auth.getUser(token);
      if (error || !data.user) return { ok: false, error: "invalid token" };
      return { ok: true, value: data.user.id };
    },

    async ownsClass(userId, classId) {
      const { data, error } = await db
        .from("classes")
        .select("id")
        .eq("id", classId)
        .eq("user_id", userId)
        .is("archived_at", null)
        .maybeSingle();
      if (error) return { ok: false, error: "class lookup failed" };
      return { ok: true, value: data !== null };
    },

    async canStart(userId) {
      const { data, error } = await db.rpc("can_start_session", { uid: userId });
      if (error) return { ok: false, error: "usage check failed" };
      return { ok: true, value: data === true };
    },

    async startLecture({ sessionId, userId, classId, consentAt }) {
      const { error } = await db
        .from("lecture_sessions")
        .upsert(
          { id: sessionId, user_id: userId, class_id: classId, consent_ack_at: consentAt, status: "recording" },
          { onConflict: "id", ignoreDuplicates: true },
        );
      return error ? { ok: false, error: "could not create lecture" } : { ok: true, value: undefined };
    },

    async saveVisual({ sessionId, userId, visual }) {
      const rowId = visualRowId(visual.id);
      if (!rowId) return { ok: false, error: "visual id is not a uuid" };
      const template = await templateRowId(visual.filled.templateId);
      if (!template.ok) return template;
      // is_favorite is left out, so updating a visual keeps the student's star.
      const { error } = await db
        .from("visuals")
        .upsert(visualRow(sessionId, userId, template.value, visual, rowId), { onConflict: "id" });
      return error ? { ok: false, error: "could not save visual" } : { ok: true, value: undefined };
    },

    async endLecture({ sessionId, endedAt, durationMs }) {
      const { error } = await db
        .from("lecture_sessions")
        .update({ ended_at: endedAt, duration_ms: Math.max(0, Math.round(durationMs)), status: "complete" })
        .eq("id", sessionId);
      return error ? { ok: false, error: "could not end lecture" } : { ok: true, value: undefined };
    },
  };
}
