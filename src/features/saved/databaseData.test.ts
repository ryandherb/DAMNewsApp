import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "../db/database.types";
import { createDatabaseData } from "./databaseData";

// A stand-in for the Supabase query builder: every call is recorded, every method
// chains, and awaiting it gives the canned result for that table. No network.
function fakeDb(results: Record<string, { data: unknown; error: unknown }>) {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "insert", "update", "delete", "eq", "is", "order", "single"]) {
      builder[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        return builder;
      };
    }
    builder["then"] = (resolve: (v: unknown) => void) => resolve(results[table] ?? { data: null, error: null });
    return builder;
  };
  return { db: { from } as unknown as SupabaseClient<Database>, calls };
}

const USER = "aaaaaaaa-0000-4000-8000-000000000001";
const session = { userId: USER, getAccessToken: () => "token-1" };

const visualRow = (id: string, started: string, startMs: number, favorite = false, payload: unknown = { latex: "x^2", spokenForm: "x squared" }) => ({
  id,
  title: "Quadratic",
  mode: "static",
  confidence: 0.9,
  source_start_ms: startMs,
  source_end_ms: startMs + 1000,
  payload,
  is_favorite: favorite,
  model_version: "model",
  templates: { key: "math.formula" },
  lecture_sessions: { class_id: "c1", started_at: started },
});

describe("database classes", () => {
  it("lists the student's classes and drops rows that don't validate", async () => {
    const { db } = fakeDb({
      classes: {
        data: [
          { id: "c1", name: "ECON 101", subject: "econ", term: null },
          { id: "c2", name: "", subject: "econ", term: null },
          { id: "c3", name: "Bio", subject: "biology", term: "Fall" },
        ],
        error: null,
      },
    });
    const result = await createDatabaseData(db, session).classes.list();
    expect(result).toEqual({ ok: true, value: [{ id: "c1", name: "ECON 101", subject: "econ", term: "" }] });
  });

  it("adds a class under the signed-in student", async () => {
    const { db, calls } = fakeDb({ classes: { data: { id: "c9", name: "Calc", subject: "math", term: "Fall 2026" }, error: null } });
    const result = await createDatabaseData(db, session).classes.add({ name: " Calc ", subject: "math", term: "Fall 2026" });
    expect(result.ok && result.value.id).toBe("c9");
    expect(calls.find((c) => c.method === "insert")?.args[0]).toEqual({ user_id: USER, name: "Calc", subject: "math", term: "Fall 2026" });
  });

  it("reports a failure in words, not a database error", async () => {
    const { db } = fakeDb({ classes: { data: null, error: { message: "relation does not exist" } } });
    const result = await createDatabaseData(db, session).classes.list();
    expect(result).toEqual({ ok: false, error: "Couldn't load your classes. Check your connection and reload." });
  });
});

describe("database figures", () => {
  it("loads earlier lectures' figures in order, with favorites, and skips invalid payloads", async () => {
    const { db } = fakeDb({
      visuals: {
        data: [
          visualRow("22222222-0000-4000-8000-000000000000", "2026-11-02T10:00:00Z", 0, true),
          visualRow("11111111-0000-4000-8000-000000000000", "2026-11-01T10:00:00Z", 5000),
          visualRow("33333333-0000-4000-8000-000000000000", "2026-11-03T10:00:00Z", 0, false, { latex: 42 }),
        ],
        error: null,
      },
    });
    const result = await createDatabaseData(db, session).visuals.load!("c1");
    if (!result.ok) throw new Error(result.error);
    expect(result.value.visuals.map((v) => v.id)).toEqual([
      "vis-11111111-0000-4000-8000-000000000000",
      "vis-22222222-0000-4000-8000-000000000000",
    ]);
    expect(result.value.favorites).toEqual(["vis-22222222-0000-4000-8000-000000000000"]);
    expect(result.value.visuals[0]).toMatchObject({ kind: "equation", latex: "x^2" });
  });

  it("stars a saved figure by its row id, and leaves sample figures alone", async () => {
    const { db, calls } = fakeDb({ visuals: { data: null, error: null } });
    const visuals = createDatabaseData(db, session).visuals;
    await visuals.setFavorite!("vis-11111111-0000-4000-8000-000000000000", true);
    expect(calls.filter((c) => c.method === "update" || c.method === "eq").map((c) => c.args)).toEqual([
      [{ is_favorite: true }],
      ["id", "11111111-0000-4000-8000-000000000000"],
    ]);
    const before = calls.length;
    expect(await visuals.setFavorite!("sample-graph", true)).toEqual({ ok: true, value: undefined });
    expect(calls).toHaveLength(before);
  });

  it("counts figures and favorites per class", async () => {
    const { db } = fakeDb({
      visuals: {
        data: [
          { is_favorite: true, lecture_sessions: { class_id: "c1" } },
          { is_favorite: false, lecture_sessions: { class_id: "c1" } },
          { is_favorite: false, lecture_sessions: { class_id: "other" } },
        ],
        error: null,
      },
    });
    const result = await createDatabaseData(db, session).visuals.counts(["c1", "c2"]);
    expect(result).toEqual({ ok: true, value: { c1: { figures: 2, favorites: 1 }, c2: { figures: 0, favorites: 0 } } });
  });
});

describe("live credentials", () => {
  it("sends the current token and class, or nothing when signed out", () => {
    const { db } = fakeDb({});
    expect(createDatabaseData(db, session).credentials("c1")).toEqual({ token: "token-1", classId: "c1" });
    expect(createDatabaseData(db, { userId: USER, getAccessToken: () => null }).credentials("c1")).toBeNull();
  });
});
