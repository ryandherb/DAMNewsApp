// @vitest-environment node
// Saving lectures, against a fake store (no network in unit tests), plus the real
// server driven over a socket with that fake store plugged in.
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { PROTOCOL_VERSION, type LiveVisual, type ServerEvent } from "../src/features/protocol";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createLectureRecorder } from "./lectureRecorder";
import { visualRow, visualRowId, type LectureStore } from "./lectureStore";
import { captureLogger, econSegments, offlineDeps } from "./testSupport";

const USER = "aaaaaaaa-0000-4000-8000-000000000001";
const CLASS = "a1000000-0000-4000-8000-000000000000";
const SESSION = "0b5c2f7e-3d4a-4b8c-9e1f-2a3b4c5d6e7f";

function fakeStore(overrides: Partial<LectureStore> = {}) {
  const calls: { method: string; args: unknown }[] = [];
  const log = (method: string, args: unknown) => calls.push({ method, args });
  const store: LectureStore = {
    async verifyUser(token) {
      log("verifyUser", token);
      return token === "good-token" ? { ok: true, value: USER } : { ok: false, error: "invalid token" };
    },
    async ownsClass(userId, classId) {
      log("ownsClass", { userId, classId });
      return { ok: true, value: classId === CLASS };
    },
    async canStart(userId) {
      log("canStart", userId);
      return { ok: true, value: true };
    },
    async startLecture(input) {
      log("startLecture", input);
      return { ok: true, value: undefined };
    },
    async saveVisual(input) {
      log("saveVisual", input);
      return { ok: true, value: undefined };
    },
    async endLecture(input) {
      log("endLecture", input);
      return { ok: true, value: undefined };
    },
    ...overrides,
  };
  return { store, calls, saved: () => calls.filter((c) => c.method === "saveVisual") };
}

const visual = (id: string, title = "Supply and demand"): LiveVisual => ({
  id,
  title,
  mode: "dynamic",
  confidence: 0.8,
  sourceSpan: { startMs: 0, endMs: 6000 },
  filled: {
    templateId: "math.formula",
    payload: { latex: "x^2", spokenForm: "x squared" },
  },
  generator: "demo",
});

const VIS_ID = "vis-9f1c2b3a-4d5e-4f60-8a7b-1c2d3e4f5a6b";

describe("lecture recorder", () => {
  it("checks the login, the class and the free-tier cap, then creates the lecture", async () => {
    const { store, calls } = fakeStore();
    const recorder = createLectureRecorder({ store, logger: captureLogger().logger, sessionId: SESSION, token: "good-token", classId: CLASS, clock: () => 0 });
    expect(await recorder.ready).toEqual({ saving: true });
    expect(calls.map((c) => c.method)).toEqual(["verifyUser", "ownsClass", "canStart", "startLecture"]);
    expect(calls[3]?.args).toEqual({ sessionId: SESSION, userId: USER, classId: CLASS, consentAt: "1970-01-01T00:00:00.000Z" });
  });

  it("holds visuals that arrive before the checks finish, keeping the newest version", async () => {
    const { store, saved } = fakeStore();
    const recorder = createLectureRecorder({ store, logger: captureLogger().logger, sessionId: SESSION, token: "good-token", classId: CLASS });
    recorder.onVisual(visual(VIS_ID, "First"));
    recorder.onVisual(visual(VIS_ID, "Updated"));
    await recorder.idle();
    expect(saved()).toHaveLength(1);
    expect((saved()[0]?.args as { visual: LiveVisual }).visual.title).toBe("Updated");
  });

  it.each([
    ["a bad token", { token: "bad" }, "invalid-login"],
    ["someone else's class", { classId: "b1000000-0000-4000-8000-000000000000" }, "not-your-class"],
  ] as const)("doesn't save with %s", async (_label, change, reason) => {
    const { store, saved } = fakeStore();
    const recorder = createLectureRecorder({
      store,
      logger: captureLogger().logger,
      sessionId: SESSION,
      token: "good-token",
      classId: CLASS,
      ...change,
    });
    recorder.onVisual(visual(VIS_ID));
    expect(await recorder.ready).toEqual({ saving: false, reason });
    await recorder.idle();
    expect(saved()).toHaveLength(0);
  });

  it("doesn't save past the free-tier cap, or when the database is down", async () => {
    const capped = fakeStore({ canStart: async () => ({ ok: true, value: false }) });
    expect(await createLectureRecorder({ store: capped.store, logger: captureLogger().logger, sessionId: SESSION, token: "good-token", classId: CLASS }).ready).toEqual({ saving: false, reason: "usage-limit" });
    const down = fakeStore({ verifyUser: async () => { throw new Error("network"); } });
    expect(await createLectureRecorder({ store: down.store, logger: captureLogger().logger, sessionId: SESSION, token: "good-token", classId: CLASS }).ready).toEqual({ saving: false, reason: "unavailable" });
  });

  it("marks the lecture complete on close", async () => {
    const { store, calls } = fakeStore();
    const recorder = createLectureRecorder({ store, logger: captureLogger().logger, sessionId: SESSION, token: "good-token", classId: CLASS, clock: () => 1000 });
    recorder.close(42_000);
    await recorder.idle();
    expect(calls.find((c) => c.method === "endLecture")?.args).toEqual({ sessionId: SESSION, endedAt: "1970-01-01T00:00:01.000Z", durationMs: 42_000 });
  });
});

describe("visual rows", () => {
  it("uses the uuid inside the server's visual id as the row id", () => {
    expect(visualRowId(VIS_ID)).toBe("9f1c2b3a-4d5e-4f60-8a7b-1c2d3e4f5a6b");
    expect(visualRowId("sample-graph")).toBeNull();
  });

  it("keeps the generator so a saved placeholder stays labelled, and never includes is_favorite", () => {
    const row = visualRow(SESSION, USER, "template-row", visual(VIS_ID, "  Spaced title  "), "row-id");
    expect(row).toMatchObject({ title: "Spaced title", model_version: "demo", source_start_ms: 0, source_end_ms: 6000 });
    expect(row).not.toHaveProperty("is_favorite");
  });
});

describe("server with a database", () => {
  async function startServer(store: LectureStore) {
    const config = loadConfig({ PORT: "0", HOST: "127.0.0.1", STATIC_DIR: "does-not-exist" });
    if (!config.ok) throw new Error(config.error);
    const { deps, lines } = offlineDeps();
    const app = createApp(config.value, deps, deps.logger, undefined, store);
    await new Promise<void>((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const base = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    return { app, base, lines };
  }

  async function until(check: () => boolean, ms = 2000) {
    const end = Date.now() + ms;
    while (!check()) {
      if (Date.now() > end) throw new Error("timed out");
      await new Promise((r) => setTimeout(r, 5));
    }
  }

  function connect(base: string, extra: Record<string, unknown>) {
    const ws = new WebSocket(`ws://${base}/ws`, { headers: { origin: `http://${base}` } });
    const events: ServerEvent[] = [];
    ws.on("message", (data) => events.push(JSON.parse(String(data)) as ServerEvent));
    ws.once("open", () =>
      ws.send(JSON.stringify({ type: "session.start", protocolVersion: PROTOCOL_VERSION, sessionId: SESSION, policyAck: true, ...extra })),
    );
    return { ws, events };
  }

  it("saves the lecture and its visuals for a signed-in student, and says so", async () => {
    const { store, saved, calls } = fakeStore();
    const { app, base, lines } = await startServer(store);
    const client = connect(base, { token: "good-token", classId: CLASS });
    await until(() => client.events.some((e) => e.type === "session.status" && e.saving === true));
    for (const segment of econSegments()) client.ws.send(JSON.stringify(segment));
    await until(() => saved().length === 1);

    const savedVisual = (saved()[0]?.args as { visual: LiveVisual; sessionId: string; userId: string });
    expect(savedVisual).toMatchObject({ sessionId: SESSION, userId: USER });
    expect(savedVisual.visual.filled.templateId).toBe("econ.graph");
    expect(calls.filter((c) => c.method === "startLecture")).toHaveLength(1);
    // Transcript text never reaches the logs.
    expect(lines.join("\n")).not.toContain("coffee");
    client.ws.close();
    await app.close();
  });

  it("tells an anonymous student the lecture isn't being saved, and still sends visuals", async () => {
    const { store, calls } = fakeStore();
    const { app, base } = await startServer(store);
    const client = connect(base, {});
    await until(() => client.events.some((e) => e.type === "session.status" && e.saving === false));
    for (const segment of econSegments()) client.ws.send(JSON.stringify(segment));
    await until(() => client.events.some((e) => e.type === "visual.upsert"));
    expect(calls).toHaveLength(0);
    client.ws.close();
    await app.close();
  });
});
