import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Segment } from "../transcript/transcript";
import type { TranscriptSink } from "./transcriptSink";
import { useSpeechRecognition } from "./useSpeechRecognition";

class FakeRecognition {
  static instances: FakeRecognition[] = [];

  continuous = false;
  interimResults = false;
  lang = "";
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    FakeRecognition.instances.push(this);
  }

  emit(results: { text: string; isFinal: boolean }[], resultIndex = 0) {
    act(() =>
      this.onresult?.({
        resultIndex,
        results: results.map((r) =>
          Object.assign([{ transcript: r.text }], { isFinal: r.isFinal }),
        ),
      }),
    );
  }

  end() {
    act(() => this.onend?.());
  }
}

function latest() {
  const rec = FakeRecognition.instances.at(-1);
  if (!rec) throw new Error("no recognition instance");
  return rec;
}

function fakeSink() {
  const sent: Segment[] = [];
  const sink: TranscriptSink = { sendSegment: (s) => sent.push(s) };
  return { sink, sent };
}

beforeEach(() => {
  FakeRecognition.instances = [];
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useSpeechRecognition sink", () => {
  it("works without a sink", () => {
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => result.current.start());
    latest().emit([{ text: "hello", isFinal: true }]);
    expect(result.current.segments.map((s) => s.text)).toEqual(["hello"]);
  });

  it("sends each final segment once and never sends interim text", () => {
    const { sink, sent } = fakeSink();
    const { result } = renderHook(() => useSpeechRecognition({ sink }));
    act(() => result.current.start());

    latest().emit([{ text: "the deriv", isFinal: false }]);
    expect(sent).toEqual([]);

    latest().emit([{ text: "the derivative of x squared", isFinal: true }]);
    latest().emit([
      { text: "the derivative of x squared", isFinal: true },
      { text: "is two", isFinal: false },
    ]);

    expect(sent.map((s) => s.text)).toEqual(["the derivative of x squared"]);
    expect(sent[0]?.id).toBe(result.current.segments[0]?.id);
  });

  it("re-sends a segment under the same id when the browser revises it", () => {
    const { sink, sent } = fakeSink();
    const { result } = renderHook(() => useSpeechRecognition({ sink }));
    act(() => result.current.start());

    latest().emit([{ text: "x squared", isFinal: true }]);
    latest().emit([{ text: "x squared plus one", isFinal: true }]);

    expect(sent.map((s) => s.text)).toEqual(["x squared", "x squared plus one"]);
    expect(sent[0]?.id).toBe(sent[1]?.id);
  });

  it("sends words that were still interim when the session ended", () => {
    const { sink, sent } = fakeSink();
    const { result } = renderHook(() => useSpeechRecognition({ sink }));
    act(() => result.current.start());

    latest().emit([{ text: "unfinished thought", isFinal: false }]);
    act(() => result.current.stop());
    latest().end();

    expect(sent.map((s) => s.text)).toEqual(["unfinished thought"]);
  });

  it("keeps recognizing when the sink throws", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const sink: TranscriptSink = {
      sendSegment: () => {
        throw new Error("offline");
      },
    };
    const { result } = renderHook(() => useSpeechRecognition({ sink }));
    act(() => result.current.start());

    latest().emit([{ text: "still here", isFinal: true }]);

    expect(result.current.status).toBe("listening");
    expect(result.current.segments.map((s) => s.text)).toEqual(["still here"]);
    expect(error).toHaveBeenCalledOnce();
  });
});
