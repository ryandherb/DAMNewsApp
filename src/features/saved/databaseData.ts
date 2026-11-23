// The signed-in student's classes and saved figures, from Supabase. Uses the
// browser client (public key) under row-level security: a student can manage their
// own classes and star their own figures; lectures and figures themselves are
// written only by the server (server/lectureStore.ts).
//
// Every row is parsed before use: database rows are input like any other.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "../db/database.types";
import { ClassInfoSchema, type ClassInfo } from "../classes/classes";
import type { ClassesStore } from "../classes/classesStore";
import type { SavedVisualsStore } from "../visuals/savedVisualsStore";
import { LiveVisualSchema, type LiveVisual } from "../protocol";
import { toPrototypeVisual } from "../live/toPrototypeVisual";
import type { AppData } from "./dataContext";

type Db = SupabaseClient<Database>;

const ClassRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  subject: z.string(),
  term: z.string().nullable(),
});

function toClassInfo(row: unknown): ClassInfo | null {
  const parsed = ClassRowSchema.safeParse(row);
  if (!parsed.success) return null;
  const info = ClassInfoSchema.safeParse({ ...parsed.data, term: parsed.data.term ?? "" });
  return info.success ? info.data : null;
}

export function createDatabaseClassesStore(db: Db, userId: string): ClassesStore {
  return {
    kind: "database",
    keepsOne: false,
    async list() {
      const { data, error } = await db
        .from("classes")
        .select("id, name, subject, term")
        .is("archived_at", null)
        .order("created_at", { ascending: true });
      if (error) return { ok: false, error: "Couldn't load your classes. Check your connection and reload." };
      return { ok: true, value: (data ?? []).flatMap((row) => toClassInfo(row) ?? []) };
    },
    async add({ name, subject, term }) {
      const { data, error } = await db
        .from("classes")
        .insert({ user_id: userId, name: name.trim(), subject, term: term.trim() || null })
        .select("id, name, subject, term")
        .single();
      const info = error ? null : toClassInfo(data);
      return info ? { ok: true, value: info } : { ok: false, error: "Couldn't add that class. Try again." };
    },
    async remove(id) {
      const { error } = await db.from("classes").delete().eq("id", id);
      return error ? { ok: false, error: "Couldn't delete that class. Try again." } : { ok: true, value: undefined };
    },
  };
}

// One saved figure, joined with its template key and lecture.
const VisualRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  mode: z.string(),
  confidence: z.number(),
  source_start_ms: z.number(),
  source_end_ms: z.number(),
  payload: z.unknown(),
  is_favorite: z.boolean(),
  model_version: z.string().nullable(),
  templates: z.object({ key: z.string() }),
  lecture_sessions: z.object({ class_id: z.string(), started_at: z.string() }),
});
type VisualRow = z.infer<typeof VisualRowSchema>;

/** The live-protocol shape of a saved row; null if it doesn't validate. */
export function liveVisualFromRow(row: VisualRow): LiveVisual | null {
  const parsed = LiveVisualSchema.safeParse({
    // Same id the live server used, so a figure seen live and later loaded is one figure.
    id: `vis-${row.id}`,
    title: row.title,
    mode: row.mode,
    confidence: row.confidence,
    sourceSpan: { startMs: row.source_start_ms, endMs: row.source_end_ms },
    filled: { templateId: row.templates.key, payload: row.payload },
    generator: row.model_version === "demo" ? "demo" : "model",
  });
  return parsed.success ? parsed.data : null;
}

const rowIdOf = (visualId: string) => (visualId.startsWith("vis-") ? visualId.slice(4) : null);

const VISUAL_COLUMNS =
  "id, title, mode, confidence, source_start_ms, source_end_ms, payload, is_favorite, model_version, templates!inner(key), lecture_sessions!inner(class_id, started_at)";

export function createDatabaseVisualsStore(db: Db): SavedVisualsStore {
  return {
    kind: "database",
    async load(classId) {
      const { data, error } = await db.from("visuals").select(VISUAL_COLUMNS).eq("lecture_sessions.class_id", classId);
      if (error) return { ok: false, error: "Couldn't load this class's saved figures." };
      const rows = ((data ?? []) as unknown[]).flatMap((raw) => {
        const parsed = VisualRowSchema.safeParse(raw);
        return parsed.success ? [parsed.data] : [];
      });
      // Oldest lecture first, then in lecture order.
      rows.sort(
        (a, b) =>
          a.lecture_sessions.started_at.localeCompare(b.lecture_sessions.started_at) ||
          a.source_start_ms - b.source_start_ms,
      );
      const visuals = rows.flatMap((row) => {
        const live = liveVisualFromRow(row);
        return live ? [{ visual: toPrototypeVisual(live), favorite: row.is_favorite }] : [];
      });
      return {
        ok: true,
        value: {
          visuals: visuals.map((v) => v.visual),
          favorites: visuals.filter((v) => v.favorite).map((v) => v.visual.id),
        },
      };
    },
    async setFavorite(visualId, favorite) {
      const rowId = rowIdOf(visualId);
      // Figures from "Load sample visuals" aren't saved; their star stays on the page.
      if (!rowId) return { ok: true, value: undefined };
      const { error } = await db.from("visuals").update({ is_favorite: favorite }).eq("id", rowId);
      return error ? { ok: false, error: "Couldn't save that favorite." } : { ok: true, value: undefined };
    },
    async counts(classIds) {
      const empty = Object.fromEntries(classIds.map((id) => [id, { figures: 0, favorites: 0 }]));
      const { data, error } = await db.from("visuals").select("is_favorite, lecture_sessions!inner(class_id)");
      if (error) return { ok: false, error: "Couldn't load figure counts." };
      const CountRow = z.object({ is_favorite: z.boolean(), lecture_sessions: z.object({ class_id: z.string() }) });
      for (const raw of (data ?? []) as unknown[]) {
        const row = CountRow.safeParse(raw);
        if (!row.success) continue;
        const entry = empty[row.data.lecture_sessions.class_id];
        if (!entry) continue;
        entry.figures += 1;
        if (row.data.is_favorite) entry.favorites += 1;
      }
      return { ok: true, value: empty };
    },
  };
}

/**
 * Everything the app needs for a signed-in student. Build it once per sign-in and
 * pass it to <DataProvider>; `getAccessToken` is read on every socket (re)connect.
 */
export function createDatabaseData(db: Db, session: { userId: string; getAccessToken: () => string | null }): AppData {
  return {
    classes: createDatabaseClassesStore(db, session.userId),
    visuals: createDatabaseVisualsStore(db),
    credentials(classId) {
      const token = session.getAccessToken();
      return token ? { token, classId } : null;
    },
  };
}
