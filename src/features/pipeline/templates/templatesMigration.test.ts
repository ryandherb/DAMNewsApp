import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { TEMPLATES } from "./catalog";

// The database's `templates` table is seeded by a migration. Every saved visual
// references one of its rows, so the rows must match the catalog exactly.

// Vitest runs from the repo root (jsdom makes import.meta.url an http: URL).
const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261113220000_seed_templates.sql"),
  "utf8",
);

const ROW = /\('([a-z0-9_.]+)', (\d+), '(\w+)', '(\w+)', \$json\$([\s\S]*?)\$json\$::jsonb\)/g;
const rows = [...migration.matchAll(ROW)].map(([, key, version, subject, kind, schema]) => ({
  key,
  version: Number(version),
  subject,
  kind,
  schema: JSON.parse(schema ?? "null") as unknown,
}));

describe("templates seed migration", () => {
  it("has exactly one version-1 row per catalog template", () => {
    expect(rows.map((r) => r.key).sort()).toEqual(TEMPLATES.map((t) => t.id).sort());
    expect(rows.every((r) => r.version === 1)).toBe(true);
  });

  for (const t of TEMPLATES) {
    it(`${t.id} matches the catalog's subject, kind and payload schema`, () => {
      const row = rows.find((r) => r.key === t.id);
      expect(row?.subject).toBe(t.subject);
      expect(row?.kind).toBe(t.visualKind);
      expect(row?.schema).toEqual(z.toJSONSchema(t.payloadSchema, { io: "input" }));
    });
  }
});
