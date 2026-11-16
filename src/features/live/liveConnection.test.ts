import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CloseCodes, type LiveVisual } from "../protocol";
import { createLiveConnection, type LiveStatus, type SocketLike } from "./liveConnection";
import { DEMO_NOTICE, toPrototypeVisual } from "./toPrototypeVisual";

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  closedWith: number | null = null;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(code = 1000) {
    this.closedWith = code;
    this.readyState = 3;
  }
  // Test controls
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(event: unknown) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const latest = () => {
  const socket = FakeSocket.all.at(-1);
  if (!socket) throw new Error("no socket");
  return socket;
};

const visual: LiveVisual = {
  id: "vis-1",
  title: "Quadratic formula",
  mode: "static",
  confidence: 0.9,
  sourceSpan: { startMs: 0, endMs: 1000 },
  filled: { templateId: "math.formula", payload: { latex: "x^2", spokenForm: "x squared" } },
  generator: "model",
};
const ready = (seq: number, resumed = false) => ({ type: "session.status", seq, state: "ready", resumed });

function setup() {
  const visuals: LiveVisual[] = [];
  const statuses: LiveStatus[] = [];
  let clock = 10_000;
  const live = createLiveConnection({
    url: "ws://test/ws",
    onVisual: (v) => visuals.push(v),
    onRetract: () => {},
    onStatus: (s) => statuses.push(s),
    createSocket: (url) => new FakeSocket(url),
    now: () => clock,
    random: () => 1,
  });
  return { live, visuals, statuses, advance: (ms: number) => (clock += ms) };
}

beforeEach(() => {
  FakeSocket.all = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("createLiveConnection", () => {
  it("starts a session, then sends segments with lecture-relative times", () => {
    const { live, advance } = setup();
    latest().open();
    live.sendSegment({ id: "1-0", text: "hello", startedAt: 10_000 });
    advance(2500);
    live.sendSegment({ id: "1-1", text: "world", startedAt: 11_000 });

    const [start, first, second] = latest().sent;
    expect(start).toMatchObject({ type: "session.start", protocolVersion: 1, policyAck: true });
    expect(start).not.toHaveProperty("resumeFromSeq");
    expect(first).toEqual({ type: "transcript.segment", id: "1-0", text: "hello", startMs: 0, endMs: 0 });
    expect(second).toEqual({ type: "transcript.segment", id: "1-1", text: "world", startMs: 1000, endMs: 2500 });
  });

  it("queues segments while connecting and sends them after session.start", () => {
    const { live } = setup();
    live.sendSegment({ id: "1-0", text: "early", startedAt: 10_000 });
    expect(latest().sent).toEqual([]);
    latest().open();
    expect(latest().sent.map((m) => m["type"])).toEqual(["session.start", "transcript.segment"]);
  });

  it("applies each visual once, in seq order", () => {
    const { visuals } = setup();
    latest().open();
    latest().receive(ready(1));
    latest().receive({ type: "visual.upsert", seq: 2, visual });
    latest().receive({ type: "visual.upsert", seq: 2, visual });
    expect(visuals).toHaveLength(1);
  });

  it("ignores messages that fail validation", () => {
    const { visuals } = setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    latest().open();
    latest().receive({ type: "visual.upsert", seq: 2, visual: { ...visual, confidence: 7 } });
    expect(visuals).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("reconnects with backoff and resumes from the last seq", () => {
    const { statuses } = setup();
    const first = latest();
    first.open();
    first.receive(ready(1));
    first.receive({ type: "visual.upsert", seq: 2, visual });
    first.drop();
    expect(statuses.at(-1)?.connection).toBe("offline");

    vi.advanceTimersByTime(499);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2);

    latest().open();
    expect(latest().sent[0]).toMatchObject({ type: "session.start", sessionId: first.sent[0]?.["sessionId"], resumeFromSeq: 2 });
    latest().receive(ready(3, true));
    expect(statuses.at(-1)?.connection).toBe("live");
  });

  it("starts counting again when the server has a fresh session", () => {
    const { visuals } = setup();
    latest().open();
    latest().receive(ready(1));
    latest().receive({ type: "visual.upsert", seq: 5, visual });
    latest().drop();
    vi.runOnlyPendingTimers();
    latest().open();
    latest().receive(ready(1, false));
    latest().receive({ type: "visual.upsert", seq: 2, visual: { ...visual, id: "vis-2" } });
    expect(visuals.map((v) => v.id)).toEqual(["vis-1", "vis-2"]);
  });

  it("stops reconnecting when another tab takes over", () => {
    const { statuses } = setup();
    latest().open();
    latest().drop(CloseCodes.replaced);
    vi.runAllTimers();
    expect(FakeSocket.all).toHaveLength(1);
    expect(statuses.at(-1)).toMatchObject({ connection: "offline", problem: expect.stringContaining("another tab") });
  });

  it("restart ends the session and opens a new one", () => {
    const { live } = setup();
    const first = latest();
    first.open();
    live.restart();
    expect(first.sent.at(-1)).toEqual({ type: "session.end" });
    expect(first.closedWith).toBe(1000);
    latest().open();
    expect(latest().sent[0]?.["sessionId"]).not.toBe(first.sent[0]?.["sessionId"]);
  });

  it("close ends the session and never reconnects", () => {
    const { live } = setup();
    latest().open();
    live.close();
    vi.runAllTimers();
    expect(FakeSocket.all).toHaveLength(1);
    expect(latest().sent.at(-1)).toEqual({ type: "session.end" });
  });
});

describe("toPrototypeVisual", () => {
  it("renders formulas through LaTeX and labels demo output", () => {
    expect(toPrototypeVisual(visual)).toEqual({
      id: "vis-1",
      kind: "equation",
      title: "Quadratic formula",
      description: "x squared",
      confidence: 0.9,
      latex: "x^2",
    });
    expect(toPrototypeVisual({ ...visual, generator: "demo" }).description.startsWith(DEMO_NOTICE)).toBe(true);
  });

  it("describes a timeline in order", () => {
    const timeline: LiveVisual = {
      ...visual,
      filled: {
        templateId: "history.timeline",
        payload: { events: [{ label: "Start", dateLabel: "1914", sortKey: 1914 }, { label: "End", dateLabel: "1918", sortKey: 1918 }] },
      },
    };
    expect(toPrototypeVisual(timeline)).toMatchObject({ kind: "timeline", description: "Timeline: 1914, Start; then 1918, End." });
  });
});

describe("saving the lecture", () => {
  it("sends the login and class with session.start, read fresh on each connect, and reports saving", () => {
    let token = "first-token";
    const statuses: LiveStatus[] = [];
    createLiveConnection({
      url: "ws://test/ws",
      onVisual: () => {},
      onRetract: () => {},
      onStatus: (s) => statuses.push(s),
      createSocket: (url) => new FakeSocket(url),
      random: () => 1,
      credentials: () => ({ token, classId: "c1000000-0000-4000-8000-000000000000" }),
    });
    latest().open();
    expect(latest().sent[0]).toMatchObject({ token: "first-token", classId: "c1000000-0000-4000-8000-000000000000" });

    latest().receive({ ...ready(1), saving: false, detail: "Not saving: sign in again to save this lecture." });
    expect(statuses.at(-1)).toMatchObject({ saving: false, savingNote: "Not saving: sign in again to save this lecture." });

    token = "refreshed-token";
    latest().drop();
    vi.advanceTimersByTime(20_000);
    latest().open();
    expect(latest().sent[0]).toMatchObject({ token: "refreshed-token" });
  });

  it("stays anonymous without credentials", () => {
    setup();
    latest().open();
    expect(latest().sent[0]).not.toHaveProperty("token");
    expect(latest().sent[0]).not.toHaveProperty("classId");
  });
});
