import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioCapture } from "./audioCapture";
import { fakeMic } from "./testFakes";
import type { AudioChunk, CaptureError } from "./types";

function setup(mic = fakeMic(), chunkMs = 1000) {
  const chunks: AudioChunk[] = [];
  const errors: CaptureError[] = [];
  const capture = new AudioCapture({
    onChunk: (c) => chunks.push(c),
    onError: (e) => errors.push(e),
    chunkMs,
    deps: mic.deps,
  });
  return { mic, capture, chunks, errors };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AudioCapture", () => {
  it("streams 16 kHz PCM chunks from the worklet and runs the context", async () => {
    const { mic, capture, chunks } = setup();
    expect(await capture.start()).toEqual({ ok: true });
    expect(capture.capturing).toBe(true);

    const context = mic.contexts[0];
    expect(context?.sampleRate).toBe(16_000);
    expect(context?.state).toBe("running");
    expect(context?.source.connect).toHaveBeenCalledWith(mic.latestNode());

    mic.latestNode().emit(new Array(16_000).fill(0.25));
    mic.latestNode().emit(new Array(4_000).fill(0.25));
    expect(chunks.map((c) => [c.seq, c.sampleRate, c.samples.length])).toEqual([[0, 16_000, 16_000]]);
  });

  it("stop() sends the buffered tail, stops every track and closes the context", async () => {
    const { mic, capture, chunks } = setup();
    await capture.start();
    mic.latestNode().emit(new Array(4_000).fill(0));
    capture.stop();

    expect(chunks.map((c) => c.samples.length)).toEqual([4_000]);
    expect(mic.allTracksStopped()).toBe(true);
    expect(mic.contexts[0]?.close).toHaveBeenCalled();
    expect(mic.latestNode().disconnect).toHaveBeenCalled();
    expect(mic.latestNode().port.onmessage).toBeNull();
    expect(capture.capturing).toBe(false);

    // Late frames from the audio thread are ignored.
    mic.latestNode().emit(new Array(16_000).fill(0));
    expect(chunks).toHaveLength(1);
  });

  it("releases the mic if stopped while the permission prompt is open", async () => {
    const { mic, capture, chunks } = setup(fakeMic({ manualPermission: true }));
    const starting = capture.start();
    capture.stop();
    mic.grant();

    expect(await starting).toEqual({ ok: false, error: "aborted" });
    expect(mic.allTracksStopped()).toBe(true);
    expect(mic.contexts).toHaveLength(0);
    expect(chunks).toHaveLength(0);
  });

  it("releases the mic if stopped while the worklet is loading", async () => {
    const mic = fakeMic();
    let finishLoading = () => {};
    vi.mocked(mic.deps.loadWorklet).mockImplementation(
      () => new Promise<void>((resolve) => (finishLoading = resolve)),
    );
    const { capture } = setup(mic);
    const starting = capture.start();
    await vi.waitFor(() => expect(mic.contexts).toHaveLength(1));
    capture.stop();
    finishLoading();

    expect(await starting).toEqual({ ok: false, error: "aborted" });
    expect(mic.allTracksStopped()).toBe(true);
    expect(mic.contexts[0]?.close).toHaveBeenCalled();
    expect(mic.nodes).toHaveLength(0);
  });

  it.each([
    ["NotAllowedError", "permission-denied"],
    ["NotFoundError", "no-microphone"],
    ["NotReadableError", "mic-busy"],
    ["TypeError", "failed"],
  ])("reports %s from getUserMedia as %s", async (name, expected) => {
    const { capture } = setup(fakeMic({ denyWith: new DOMException("no", name) }));
    expect(await capture.start()).toEqual({ ok: false, error: expected });
    expect(capture.capturing).toBe(false);
  });

  it("falls back to the device rate when the browser can't resample the mic", async () => {
    const { mic, capture, chunks } = setup(fakeMic({ deviceRate: 44_100 }));
    expect(await capture.start()).toEqual({ ok: true });

    expect(mic.contexts.map((c) => c.sampleRate)).toEqual([16_000, 44_100]);
    expect(mic.contexts[0]?.close).toHaveBeenCalled();
    mic.latestNode().emit(new Array(44_100).fill(0));
    expect(chunks[0]?.sampleRate).toBe(44_100);
    expect(mic.allTracksStopped()).toBe(false);
  });

  it("stops and reports mic-lost when the track ends on its own", async () => {
    const { mic, capture, errors } = setup();
    await capture.start();
    mic.streams[0]?.tracks[0]?.end();

    expect(errors).toEqual(["mic-lost"]);
    expect(capture.capturing).toBe(false);
    expect(mic.contexts[0]?.close).toHaveBeenCalled();
  });

  it("keeps capturing when the chunk consumer throws", async () => {
    const mic = fakeMic();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const capture = new AudioCapture({
      onChunk: () => {
        throw new Error("socket closed");
      },
      chunkMs: 1000,
      deps: mic.deps,
    });
    await capture.start();
    mic.latestNode().emit(new Array(32_000).fill(0));

    expect(console.error).toHaveBeenCalledTimes(2);
    expect(capture.capturing).toBe(true);
  });

  it("restarts cleanly after a stop", async () => {
    const { mic, capture } = setup();
    await capture.start();
    capture.stop();
    expect(await capture.start()).toEqual({ ok: true });
    expect(mic.streams).toHaveLength(2);
    expect(mic.streams[0]?.tracks[0]?.stop).toHaveBeenCalled();
    expect(mic.streams[1]?.tracks[0]?.stop).not.toHaveBeenCalled();
  });
});
