import type { AudioChunk } from "../types";

export const MIN_CHUNK_MS = 1000;
export const MAX_CHUNK_MS = 3000;
export const DEFAULT_CHUNK_MS = 2000;

export interface ChunkerOptions {
  sampleRate: number;
  chunkMs: number;
  onChunk: (chunk: AudioChunk) => void;
}

export interface Chunker {
  /** Adds float samples in [-1, 1]. Emits a chunk each time one fills. */
  push(frame: Float32Array): void;
  /** Emits whatever is buffered as a final, shorter chunk. */
  flush(): void;
}

/** Float sample → 16-bit PCM. Out-of-range values clip; NaN becomes silence. */
export function toInt16(x: number): number {
  if (Number.isNaN(x)) return 0;
  const clamped = Math.max(-1, Math.min(1, x));
  return Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff);
}

/**
 * Groups audio frames into fixed-length PCM chunks. Holds at most one chunk in
 * progress; each finished chunk is handed to `onChunk` and not kept, so
 * memory stays bounded however long the lecture runs.
 */
export function createChunker({ sampleRate, chunkMs, onChunk }: ChunkerOptions): Chunker {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be a positive number, got ${sampleRate}`);
  }
  if (!(chunkMs >= MIN_CHUNK_MS && chunkMs <= MAX_CHUNK_MS)) {
    throw new RangeError(`chunkMs must be ${MIN_CHUNK_MS}–${MAX_CHUNK_MS}, got ${chunkMs}`);
  }

  const size = Math.round((sampleRate * chunkMs) / 1000);
  let buffer = new Int16Array(size);
  let filled = 0;
  let emittedSamples = 0;
  let seq = 0;

  function emit(samples: Int16Array) {
    onChunk({
      seq: seq++,
      sampleRate,
      startMs: (emittedSamples * 1000) / sampleRate,
      durationMs: (samples.length * 1000) / sampleRate,
      samples,
    });
    emittedSamples += samples.length;
  }

  return {
    push(frame) {
      for (let i = 0; i < frame.length; i++) {
        buffer[filled++] = toInt16(frame[i] ?? 0);
        if (filled === size) {
          emit(buffer);
          buffer = new Int16Array(size);
          filled = 0;
        }
      }
    },
    flush() {
      if (filled === 0) return;
      emit(buffer.slice(0, filled));
      filled = 0;
    },
  };
}
