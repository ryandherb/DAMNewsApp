import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { fakeMic } from "./testFakes";
import type { AudioChunk } from "./types";
import { CAPTURE_ERROR_MESSAGES, useAudioCapture } from "./useAudioCapture";

afterEach(() => {
  cleanup();
});

function render(mic = fakeMic()) {
  const chunks: AudioChunk[] = [];
  const hook = renderHook(() => useAudioCapture({ onChunk: (c) => chunks.push(c), chunkMs: 1000, deps: mic.deps }));
  return { mic, chunks, hook };
}

describe("useAudioCapture", () => {
  it("goes idle → starting → capturing and delivers chunks", async () => {
    const { mic, chunks, hook } = render();
    expect(hook.result.current.status).toBe("idle");

    await act(() => hook.result.current.start());
    expect(hook.result.current.status).toBe("capturing");
    expect(hook.result.current.error).toBeNull();

    mic.latestNode().emit(new Array(16_000).fill(0));
    expect(chunks).toHaveLength(1);
  });

  it("stop() releases the mic and goes idle", async () => {
    const { mic, hook } = render();
    await act(() => hook.result.current.start());
    act(() => hook.result.current.stop());

    expect(hook.result.current.status).toBe("idle");
    expect(mic.allTracksStopped()).toBe(true);
  });

  it("releases the mic on unmount", async () => {
    const { mic, hook } = render();
    await act(() => hook.result.current.start());
    hook.unmount();

    expect(mic.allTracksStopped()).toBe(true);
    expect(mic.contexts[0]?.close).toHaveBeenCalled();
  });

  it("releases the mic when unmounted while the permission prompt is open", async () => {
    const { mic, hook } = render(fakeMic({ manualPermission: true }));
    let starting: Promise<void> = Promise.resolve();
    act(() => {
      starting = hook.result.current.start();
    });
    expect(hook.result.current.status).toBe("starting");
    hook.unmount();
    mic.grant();
    await starting;

    expect(mic.allTracksStopped()).toBe(true);
    expect(mic.contexts).toHaveLength(0);
  });

  it("shows a readable message when permission is denied", async () => {
    const { hook } = render(fakeMic({ denyWith: new DOMException("no", "NotAllowedError") }));
    await act(() => hook.result.current.start());

    expect(hook.result.current.status).toBe("idle");
    expect(hook.result.current.error).toBe(CAPTURE_ERROR_MESSAGES["permission-denied"]);
  });

  it("goes idle with a message when the mic is unplugged", async () => {
    const { mic, hook } = render();
    await act(() => hook.result.current.start());
    act(() => mic.streams[0]?.tracks[0]?.end());

    expect(hook.result.current.status).toBe("idle");
    expect(hook.result.current.error).toBe(CAPTURE_ERROR_MESSAGES["mic-lost"]);
  });

  it("keeps the latest onChunk without restarting capture", async () => {
    const mic = fakeMic();
    const first: AudioChunk[] = [];
    const second: AudioChunk[] = [];
    const hook = renderHook(
      ({ sink }) => useAudioCapture({ onChunk: (c) => sink.push(c), chunkMs: 1000, deps: mic.deps }),
      { initialProps: { sink: first } },
    );
    await act(() => hook.result.current.start());
    hook.rerender({ sink: second });
    mic.latestNode().emit(new Array(16_000).fill(0));

    expect(first).toHaveLength(0);
    expect(second).toHaveLength(1);
    expect(mic.streams).toHaveLength(1);
  });
});
