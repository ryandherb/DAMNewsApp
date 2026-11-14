// @vitest-environment node
// The real server on a random port, driven by a real WebSocket client.
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { CloseCodes, PROTOCOL_VERSION, type ServerEvent } from "../src/features/protocol";
import { createApp, type App } from "./app";
import { loadConfig } from "./config";
import { econSegments, offlineDeps } from "./testSupport";

let app: App;
let base: string;

beforeEach(async () => {
  const config = loadConfig({ PORT: "0", HOST: "127.0.0.1", STATIC_DIR: "does-not-exist" });
  if (!config.ok) throw new Error(config.error);
  const { deps } = offlineDeps();
  app = createApp(config.value, deps, deps.logger);
  await new Promise<void>((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  base = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});

afterEach(() => app.close());

function connect(origin = `http://${base}`) {
  const ws = new WebSocket(`ws://${base}/ws`, { headers: { origin } });
  const events: ServerEvent[] = [];
  ws.on("message", (data) => events.push(JSON.parse(String(data)) as ServerEvent));
  const opened = new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
  const closed = new Promise<number>((resolve) => ws.once("close", (code) => resolve(code)));
  return { ws, events, opened, closed };
}

async function until(check: () => boolean, ms = 2000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 5));
  }
}

const sessionId = "0b5c2f7e-3d4a-4b8c-9e1f-2a3b4c5d6e7f";
const start = (resumeFromSeq?: number) =>
  JSON.stringify({
    type: "session.start",
    protocolVersion: PROTOCOL_VERSION,
    sessionId,
    policyAck: true,
    ...(resumeFromSeq === undefined ? {} : { resumeFromSeq }),
  });

describe("server", () => {
  it("answers /healthz", async () => {
    const res = await fetch(`http://${base}/healthz`);
    expect(await res.json()).toEqual({ ok: true, sessions: 0 });
  });

  it("turns transcript sent over the socket into a visual.upsert", async () => {
    const client = connect();
    await client.opened;
    client.ws.send(start());
    for (const segment of econSegments()) client.ws.send(JSON.stringify(segment));
    await until(() => client.events.some((e) => e.type === "visual.upsert"));

    expect(client.events[0]).toMatchObject({ type: "session.status", state: "ready", resumed: false, seq: 1 });
    const upsert = client.events.find((e) => e.type === "visual.upsert");
    expect(upsert?.type === "visual.upsert" && upsert.visual.filled.templateId).toBe("econ.graph");
    client.ws.close();
  });

  it("resumes after a reconnect without repeating visuals", async () => {
    const first = connect();
    await first.opened;
    first.ws.send(start());
    for (const segment of econSegments()) first.ws.send(JSON.stringify(segment));
    await until(() => first.events.some((e) => e.type === "visual.upsert"));
    const lastSeq = Math.max(...first.events.map((e) => e.seq));
    first.ws.close();
    await first.closed;

    const second = connect();
    await second.opened;
    second.ws.send(start(lastSeq));
    await until(() => second.events.length > 0);
    expect(second.events).toHaveLength(1);
    expect(second.events[0]).toMatchObject({ type: "session.status", resumed: true });
    expect(second.events[0]?.seq).toBeGreaterThan(lastSeq);
    second.ws.close();
  });

  it("refuses a page from another origin", async () => {
    const client = connect("https://evil.example");
    await expect(client.opened).rejects.toThrow(/403/);
  });

  it("closes the socket on an invalid message", async () => {
    const client = connect();
    await client.opened;
    client.ws.send("{not json");
    expect(await client.closed).toBe(CloseCodes.protocolError);
  });

  it("requires session.start before transcript", async () => {
    const client = connect();
    await client.opened;
    client.ws.send(JSON.stringify(econSegments()[0]));
    expect(await client.closed).toBe(CloseCodes.protocolError);
  });

  it("closes the older socket when a second tab takes over the session", async () => {
    const first = connect();
    await first.opened;
    first.ws.send(start());
    await until(() => first.events.length > 0);
    const second = connect();
    await second.opened;
    second.ws.send(start(1));
    expect(await first.closed).toBe(CloseCodes.replaced);
    second.ws.close();
  });
});
