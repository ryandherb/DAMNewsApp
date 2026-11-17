import { useCallback, useEffect, useRef, useState } from "react";
import { AudioCapture, type AudioCaptureDeps, isAudioCaptureSupported } from "./audioCapture";
import type { AudioChunk, CaptureError } from "./types";

export type CaptureStatus = "idle" | "starting" | "capturing";

export const CAPTURE_ERROR_MESSAGES: Record<CaptureError, string> = {
  unsupported: "This browser can't capture microphone audio. Please use a current version of Chrome, Edge or Firefox.",
  "permission-denied":
    "Microphone access was denied. Allow the microphone in your browser settings, then choose Try again.",
  "no-microphone": "No microphone was found. Connect a microphone, then choose Try again.",
  "mic-busy":
    "The microphone is in use by another app or couldn't be opened. Close other apps using it, then choose Try again.",
  "mic-lost": "The microphone was disconnected. Reconnect it, then choose Try again.",
  failed: "Audio capture stopped unexpectedly. Choose Try again to restart it.",
};

export interface UseAudioCaptureOptions {
  /** Receives each ~chunkMs chunk. May change between renders without restarting capture. */
  onChunk: (chunk: AudioChunk) => void;
  /** 1000–3000. Read when capture starts. */
  chunkMs?: number;
  /** For tests. */
  deps?: AudioCaptureDeps;
}

/**
 * Microphone capture for the lecture page. The audio itself never passes
 * through React state; this hook only exposes status and the start/stop
 * controls. Unmounting always releases the mic.
 */
export function useAudioCapture({ onChunk, chunkMs, deps }: UseAudioCaptureOptions) {
  const [supported] = useState(() => (deps ? true : isAudioCaptureSupported()));
  const [status, setStatus] = useState<CaptureStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const capture = useRef<AudioCapture | null>(null);
  const onChunkRef = useRef(onChunk);
  useEffect(() => {
    onChunkRef.current = onChunk;
  }, [onChunk]);

  const stop = useCallback(() => {
    capture.current?.stop();
    capture.current = null;
    setStatus("idle");
  }, []);

  const start = useCallback(async () => {
    if (!supported) {
      setError(CAPTURE_ERROR_MESSAGES.unsupported);
      return;
    }
    capture.current?.stop();
    const current = new AudioCapture({
      onChunk: (chunk) => onChunkRef.current(chunk),
      onError: (err) => {
        if (capture.current !== current) return;
        capture.current = null;
        setStatus("idle");
        setError(CAPTURE_ERROR_MESSAGES[err]);
      },
      ...(chunkMs === undefined ? {} : { chunkMs }),
      ...(deps === undefined ? {} : { deps }),
    });
    capture.current = current;
    setError(null);
    setStatus("starting");

    const result = await current.start();
    // Stopped, restarted or unmounted while waiting: that path already cleaned up.
    if (capture.current !== current) return;
    if (result.ok) {
      setStatus("capturing");
    } else {
      capture.current = null;
      setStatus("idle");
      if (result.error !== "aborted") setError(CAPTURE_ERROR_MESSAGES[result.error]);
    }
  }, [supported, chunkMs, deps]);

  // The mic indicator must never outlive the component.
  useEffect(
    () => () => {
      capture.current?.stop();
      capture.current = null;
    },
    [],
  );

  return { supported, status, error, start, stop };
}
