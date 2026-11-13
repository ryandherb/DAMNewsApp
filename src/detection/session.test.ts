import { describe, expect, it } from "vitest";
import type { DetectionSignal, TranscriptChunk } from "./contracts";
import { createSession, tokenOverlap } from "./session";

const chunk = (text: string, startMs: number, isFinal = true): TranscriptChunk => ({
  sessionId: "s1",
  text,
  startMs,
  endMs: startMs + 1000,
  isFinal,
});

const signal = (windowText: string, endMs: number, extra: Partial<DetectionSignal> = {}): DetectionSignal => ({
  id: `sig-${endMs}`,
  sessionId: "s1",
  windowText,
  confidence: 0.9,
  subject: "econ",
  visualType: "graph",
  modeHint: "static",
  keywords: [],
  startMs: 0,
  endMs,
  ...extra,
});

describe("window", () => {
  it("is null before any finalized text", () => {
    expect(createSession().getWindow()).toBeNull();
  });

  it("joins sentences and spans first start to last end", () => {
    const s = createSession();
    s.addChunk(chunk("one.", 0));
    s.addChunk(chunk("two.", 1000));
    expect(s.getWindow()).toEqual({ windowText: "one. two.", startMs: 0, endMs: 2000 });
  });

  it("rolls: keeps only the last N finalized sentences (default 4)", () => {
    const s = createSession();
    for (let i = 1; i <= 6; i++) s.addChunk(chunk(`s${i}`, i * 1000));
    expect(s.getWindow()).toEqual({ windowText: "s3 s4 s5 s6", startMs: 3000, endMs: 7000 });
  });

  it("honors a custom window size and rejects an invalid one", () => {
    const s = createSession({ windowSize: 2 });
    for (let i = 1; i <= 3; i++) s.addChunk(chunk(`s${i}`, i * 1000));
    expect(s.getWindow()?.windowText).toBe("s2 s3");
    expect(() => createSession({ windowSize: 0 })).toThrow(RangeError);
  });

  it("ignores non-final (partial) chunks and blank text", () => {
    const s = createSession();
    s.addChunk(chunk("the derivative of", 0, false));
    expect(s.getWindow()).toBeNull();
    s.addChunk(chunk("the derivative of x squared", 0));
    s.addChunk(chunk("is two", 1500, false));
    s.addChunk(chunk("   ", 2000));
    expect(s.getWindow()).toEqual({ windowText: "the derivative of x squared", startMs: 0, endMs: 1000 });
  });
});

describe("cooldown (lecture time)", () => {
  it("suppresses a signal within 8s of the last one, allows it at 8s", () => {
    const s = createSession();
    expect(s.admit(signal("alpha beta", 10_000)).emit).toBe(true);
    expect(s.admit(signal("gamma delta", 17_999))).toEqual({ emit: false, reason: "cooldown" });
    expect(s.admit(signal("gamma delta", 18_000)).emit).toBe(true);
  });

  it("measures from the last EMITTED signal, not a suppressed one", () => {
    const s = createSession();
    s.admit(signal("alpha", 10_000));
    s.admit(signal("beta", 15_000)); // suppressed
    expect(s.admit(signal("gamma", 18_000)).emit).toBe(true);
  });

  it("is configurable and ignores the wall clock", () => {
    let wall = 0;
    const s = createSession({ cooldownMs: 1000, clock: () => wall });
    s.admit(signal("alpha", 5_000));
    wall += 10 * 60 * 1000; // lots of wall time passes; lecture time does not
    expect(s.admit(signal("beta", 5_500))).toEqual({ emit: false, reason: "cooldown" });
  });
});

describe("dynamic bypass", () => {
  it("lets a dynamic signal through during cooldown", () => {
    const s = createSession();
    s.admit(signal("here is the demand curve", 10_000));
    const dynamic = signal("now shift it right", 11_000, { modeHint: "dynamic", followsSignalId: "sig-10000" });
    expect(s.check(dynamic).emit).toBe(true);
    expect(s.admit(dynamic).emit).toBe(true);
  });

  it("still dedupes a dynamic signal that repeats the last window", () => {
    const s = createSession();
    const text = "now shift the demand curve to the right please";
    s.admit(signal(text, 10_000));
    const dynamic = signal(text, 11_000, { modeHint: "dynamic", followsSignalId: "sig-10000" });
    expect(s.admit(dynamic)).toEqual({ emit: false, reason: "duplicate" });
  });

  it("restarts the cooldown from an admitted dynamic signal", () => {
    const s = createSession();
    s.admit(signal("alpha", 10_000));
    s.admit(signal("beta", 11_000, { modeHint: "dynamic", followsSignalId: "x" }));
    expect(s.admit(signal("gamma", 15_000))).toEqual({ emit: false, reason: "cooldown" });
  });
});

describe("dedupe", () => {
  const nine = "a b c d e f g h i";

  it("computes token overlap as Jaccard on lowercase words", () => {
    expect(tokenOverlap("A b c", "a B c")).toBe(1);
    expect(tokenOverlap("a b", "c d")).toBe(0);
    expect(tokenOverlap("", "a")).toBe(0);
    expect(tokenOverlap("a b c d", "a b c e")).toBeCloseTo(3 / 5);
  });

  it("suppresses a window overlapping the last signal by more than 0.8", () => {
    const s = createSession();
    s.admit(signal(`${nine} j`, 10_000)); // 10 words
    // 10 shared of 11 union ~ 0.91
    expect(s.admit(signal(`${nine} j k`, 30_000))).toEqual({ emit: false, reason: "duplicate" });
  });

  it("treats exactly 0.8 as not a duplicate", () => {
    const s = createSession();
    s.admit(signal(`${nine}`, 10_000)); // 9 words
    // shares 8 of 9, other has 1 new word: union 10 -> 0.8
    expect(s.admit(signal("a b c d e f g h z", 30_000)).emit).toBe(true);
  });

  it("allows a clearly different window and does not update on suppression", () => {
    const s = createSession();
    s.admit(signal(`${nine} j`, 10_000));
    s.admit(signal(`${nine} j k`, 30_000)); // suppressed duplicate
    expect(s.admit(signal("completely different words here", 40_000)).emit).toBe(true);
  });

  it("check() never changes state", () => {
    const s = createSession();
    expect(s.check(signal("alpha", 10_000)).emit).toBe(true);
    expect(s.check(signal("alpha", 10_001)).emit).toBe(true); // nothing was recorded
  });
});

describe("peek", () => {
  it("reports nothing before any signal, then cooldown and duplicate without changing state", () => {
    const s = createSession();
    expect(s.peek("alpha beta", 5_000)).toEqual({ inCooldown: false, duplicate: false });
    s.admit(signal("alpha beta gamma", 10_000));
    expect(s.peek("alpha beta gamma", 12_000)).toEqual({ inCooldown: true, duplicate: true });
    expect(s.peek("something new", 18_000)).toEqual({ inCooldown: false, duplicate: false });
    expect(s.peek("something new", 12_000)).toEqual({ inCooldown: true, duplicate: false });
  });
});

describe("TTL (injected clock)", () => {
  it("expires after idle time and is refreshed by chunks, including partials", () => {
    let wall = 1_000;
    const s = createSession({ ttlMs: 5_000, clock: () => wall });
    wall += 4_999;
    expect(s.isExpired()).toBe(false);
    s.addChunk(chunk("hi", 0, false));
    wall += 4_999;
    expect(s.isExpired()).toBe(false);
    wall += 1;
    expect(s.isExpired()).toBe(true);
  });
});
