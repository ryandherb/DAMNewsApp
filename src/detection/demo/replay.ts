// Pure helpers for the replay demo: parse transcript lines and format output.

import type { DetectionSignal, TranscriptChunk } from "../contracts";
import { shouldEscalate } from "../prefilter";
import { caretLine, highlight } from "../render";

export interface Chunk {
  /** Seconds from lecture start, or null if the line had no "mm:ss " prefix. */
  seconds: number | null;
  text: string;
}

const TIMESTAMP = /^(\d{1,3}):([0-5]\d)\s+(.*)$/;

export function parseTranscript(raw: string): Chunk[] {
  const chunks: Chunk[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    const m = TIMESTAMP.exec(trimmed);
    if (m?.[1] !== undefined && m[2] !== undefined && m[3] !== undefined) {
      chunks.push({ seconds: Number(m[1]) * 60 + Number(m[2]), text: m[3] });
    } else {
      chunks.push({ seconds: null, text: trimmed });
    }
  }
  return chunks;
}

export function formatTimestamp(seconds: number | null): string {
  if (seconds === null) return "--:--";
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export interface RenderOptions {
  color: boolean;
  /** Print a caret line beneath the chunk. */
  marks: boolean;
  /** Print the per-chunk "ESCALATE" line. Default true. The agent CLI turns it off: it decides on windows. */
  escalate?: boolean;
}

/** Render one chunk (plus marks and escalate line, if any) as the lines to print. */
export function renderChunk(chunk: Chunk, { color, marks, escalate = true }: RenderOptions): string[] {
  const result = shouldEscalate(chunk.text);
  const prefix = `[${formatTimestamp(chunk.seconds)}] `;
  const lines = [prefix + highlight(chunk.text, result.matches, { color })];
  if (marks && result.matches.length > 0) {
    lines.push(" ".repeat(prefix.length) + caretLine(chunk.text, result.matches));
  }
  if (escalate && result.escalate) lines.push(`  ↳ ESCALATE [rules: ${result.reasons.join(", ")}]`);
  return lines;
}

const DEFAULT_GAP_SECONDS = 3;

/** Real-time delay (ms) to wait before printing chunk `index` at the given speed. 0 = no delay. */
export function delayBefore(chunks: readonly Chunk[], index: number, speed: number): number {
  if (speed <= 0 || index === 0) return 0;
  const prev = chunks[index - 1]?.seconds ?? null;
  const cur = chunks[index]?.seconds ?? null;
  const gap = prev !== null && cur !== null ? Math.max(0, cur - prev) : DEFAULT_GAP_SECONDS;
  return (gap * 1000) / speed;
}

const FALLBACK_STEP_MS = 3_000;
const CHUNK_DURATION_MS = 2_000;

/** Turn parsed lines into agent chunks. Lines without a timestamp follow the previous one by 3 s. */
export function toTranscriptChunks(chunks: readonly Chunk[], sessionId: string): TranscriptChunk[] {
  let previousStart = -FALLBACK_STEP_MS;
  return chunks.map((chunk) => {
    const startMs = chunk.seconds !== null ? chunk.seconds * 1000 : previousStart + FALLBACK_STEP_MS;
    previousStart = startMs;
    return { sessionId, text: chunk.text, startMs, endMs: startMs + CHUNK_DURATION_MS, isFinal: true };
  });
}

/** `▶ SIGNAL econ/graph/dynamic 0.91 follows=sig_3 keywords: ["shifts", "demand curve"]` */
export function formatSignalLine(signal: DetectionSignal): string {
  const follows = signal.followsSignalId !== undefined ? ` follows=${signal.followsSignalId}` : "";
  const keywords = signal.keywords.map((k) => JSON.stringify(k)).join(", ");
  return `▶ SIGNAL ${signal.subject}/${signal.visualType}/${signal.modeHint} ${signal.confidence.toFixed(2)}${follows} keywords: [${keywords}]`;
}

/** The full signal as indented JSON, for --json. */
export function formatSignalJson(signal: DetectionSignal): string {
  return JSON.stringify(signal, null, 2)
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");
}
