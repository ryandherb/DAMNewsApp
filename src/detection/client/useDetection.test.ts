import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DetectionSignal } from "../contracts";
import { useDetection, type DetectionSegment } from "./useDetection";

interface Call {
  url: string;
  body: { sessionId: string; text: string; startMs: number; endMs: number } | null;
}

let calls: Call[];
let chunkReply: (body: NonNullable<Call["body"]>) => unknown;

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  calls = [];
  chunkReply = () => ({ signals: [], errors: [] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as NonNullable<Call["body"]>) : null;
      calls.push({ url, body });
      if (url.endsWith("/info")) return json({ classifier: "rules" });
      return json(chunkReply(body!));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const seg = (id: string, text: string, startedAt: number): DetectionSegment => ({ id, text, startedAt });
const chunkCalls = () => calls.filter((c) => c.url.endsWith("/chunk"));

const signalFor = (body: NonNullable<Call["body"]>, keywords: string[]): DetectionSignal => ({
  id: `sig_${body.startMs}`,
  sessionId: body.sessionId,
  windowText: body.text,
  confidence: 0.9,
  subject: "math",
  visualType: "graph",
  modeHint: "static",
  keywords,
  startMs: body.startMs,
  endMs: body.endMs,
});

describe("useDetection", () => {
  it("sends each segment once, in order, with times relative to the first segment", async () => {
    const first = [seg("a", "plot the graph", 10_000)];
    const { rerender, result } = renderHook(({ segments }) => useDetection(segments, true), {
      initialProps: { segments: first },
    });
    rerender({ segments: [...first, seg("b", "now the slope", 13_000)] });
    rerender({ segments: [...first, seg("b", "now the slope", 13_000)] });

    await waitFor(() => expect(result.current.pending).toBe(0));
    expect(chunkCalls().map((c) => [c.body?.text, c.body?.startMs])).toEqual([
      ["plot the graph", 0],
      ["now the slope", 3000],
    ]);
    expect(new Set(chunkCalls().map((c) => c.body?.sessionId)).size).toBe(1);
    expect(result.current.classifier).toBe("rules");
  });

  it("attributes signal keywords to the segments inside the signal window", async () => {
    chunkReply = (body) => ({ signals: [signalFor(body, ["graph"])], errors: [] });
    const { result } = renderHook(() => useDetection([seg("a", "plot the graph", 0)], true));

    await waitFor(() => expect(result.current.signals).toHaveLength(1));
    expect(result.current.keywordsBySegment.get("a")).toEqual(["graph"]);
  });

  it("sends nothing while disabled", async () => {
    const { result } = renderHook(() => useDetection([seg("a", "plot the graph", 0)], false));
    await Promise.resolve();
    expect(calls).toEqual([]);
    expect(result.current.classifier).toBeNull();
  });

  it("starts a new session when the transcript is cleared", async () => {
    chunkReply = (body) => ({ signals: [signalFor(body, ["graph"])], errors: [] });
    const { rerender, result } = renderHook(({ segments }) => useDetection(segments, true), {
      initialProps: { segments: [seg("a", "plot the graph", 0)] },
    });
    await waitFor(() => expect(result.current.signals).toHaveLength(1));

    rerender({ segments: [] });
    expect(result.current.signals).toEqual([]);
    rerender({ segments: [seg("c", "draw the curve", 5000)] });
    await waitFor(() => expect(chunkCalls()).toHaveLength(2));

    const [before, after] = chunkCalls();
    expect(after?.body?.sessionId).not.toBe(before?.body?.sessionId);
    expect(after?.body?.startMs).toBe(0);
  });

  it("reports server problems instead of throwing, and ignores malformed replies", async () => {
    chunkReply = () => ({ signals: [{ not: "a signal" }], errors: [] });
    const { result } = renderHook(() => useDetection([seg("a", "plot the graph", 0)], true));

    await waitFor(() => expect(result.current.error).toMatch(/Detection request failed/));
    expect(result.current.signals).toEqual([]);
    expect(result.current.pending).toBe(0);
  });
});
