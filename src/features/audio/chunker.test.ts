import { describe, expect, it } from "vitest";
import type { AudioChunk } from "./types";
import { createChunker, toInt16 } from "./utils/chunker";

function collect(sampleRate: number, chunkMs: number) {
  const chunks: AudioChunk[] = [];
  const chunker = createChunker({ sampleRate, chunkMs, onChunk: (c) => chunks.push(c) });
  return { chunker, chunks };
}

describe("toInt16", () => {
  it("maps [-1, 1] onto the 16-bit range and clips beyond it", () => {
    expect(toInt16(0)).toBe(0);
    expect(toInt16(1)).toBe(32767);
    expect(toInt16(-1)).toBe(-32768);
    expect(toInt16(0.5)).toBe(16384);
    expect(toInt16(3)).toBe(32767);
    expect(toInt16(-3)).toBe(-32768);
  });

  it("turns NaN into silence", () => {
    expect(toInt16(Number.NaN)).toBe(0);
  });
});

describe("createChunker", () => {
  it("emits fixed-length chunks in order, however the frames are split", () => {
    // 1 s at 1 kHz = 1000 samples per chunk.
    const { chunker, chunks } = collect(1000, 1000);
    chunker.push(new Float32Array(700).fill(0.5));
    expect(chunks).toHaveLength(0);
    chunker.push(new Float32Array(1600).fill(0.5));

    expect(chunks.map((c) => [c.seq, c.startMs, c.durationMs, c.samples.length])).toEqual([
      [0, 0, 1000, 1000],
      [1, 1000, 1000, 1000],
    ]);
    expect(chunks.every((c) => c.sampleRate === 1000)).toBe(true);
    expect(chunks[0]?.samples[0]).toBe(16384);
  });

  it("flushes the remainder as a shorter final chunk, then nothing", () => {
    const { chunker, chunks } = collect(1000, 2000);
    chunker.push(new Float32Array(2500));
    chunker.flush();
    chunker.flush();

    expect(chunks.map((c) => [c.seq, c.startMs, c.samples.length])).toEqual([
      [0, 0, 2000],
      [1, 2000, 500],
    ]);
  });

  it("hands each chunk its own buffer", () => {
    const { chunker, chunks } = collect(1000, 1000);
    chunker.push(new Float32Array(1000).fill(1));
    chunker.push(new Float32Array(1000).fill(-1));
    expect(chunks[0]?.samples[0]).toBe(32767);
    expect(chunks[1]?.samples[0]).toBe(-32768);
  });

  it("rejects chunk lengths outside 1–3 s and bad sample rates", () => {
    const onChunk = () => {};
    expect(() => createChunker({ sampleRate: 16000, chunkMs: 500, onChunk })).toThrow(RangeError);
    expect(() => createChunker({ sampleRate: 16000, chunkMs: 3500, onChunk })).toThrow(RangeError);
    expect(() => createChunker({ sampleRate: 16000, chunkMs: Number.NaN, onChunk })).toThrow(RangeError);
    expect(() => createChunker({ sampleRate: 0, chunkMs: 2000, onChunk })).toThrow(RangeError);
  });
});
