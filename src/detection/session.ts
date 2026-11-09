// Per-session detection state: rolling window of finalized speech, plus cooldown and dedupe
// bookkeeping for emitted signals. Pure and synchronous; no I/O, no module-level state.
//
// Cooldown and window times are lecture time (chunk/signal timestamps). The injectable clock
// is wall time and is used only for the session TTL.

import type { DetectionSignal, TranscriptChunk } from "./contracts";

export type Clock = () => number;

export interface SessionOptions {
  /** Number of finalized sentences kept in the rolling window. Default 4. */
  windowSize?: number;
  /** Minimum lecture time between emitted signals, in ms. Default 8000. */
  cooldownMs?: number;
  /** A signal whose window overlaps the last emitted one by MORE than this is a duplicate. Default 0.8. */
  dedupeThreshold?: number;
  /** Idle time after which the session is expired, per the clock. Default 30 minutes. */
  ttlMs?: number;
  /** Wall-clock source (ms). Default Date.now. Only used for the TTL. */
  clock?: Clock;
}

export interface SessionWindow {
  windowText: string;
  startMs: number;
  endMs: number;
}

export type SignalDecision =
  | { emit: true }
  | { emit: false; reason: "cooldown" | "duplicate" };

export interface DetectionSession {
  /** Add a chunk. Non-final chunks are ignored (they never enter the window). */
  addChunk(chunk: TranscriptChunk): void;
  /** The current window, or null while no finalized text has arrived. */
  getWindow(): SessionWindow | null;
  /**
   * Cheap pre-classification look at cooldown/dedupe for a window ending at endMs, before a
   * signal (and its modeHint) exists. Does not change state.
   */
  peek(windowText: string, endMs: number): { inCooldown: boolean; duplicate: boolean };
  /** Would this signal be emitted? Does not change state. */
  check(signal: DetectionSignal): SignalDecision;
  /** check(), and if the signal is emitted, remember it as the last signal. */
  admit(signal: DetectionSignal): SignalDecision;
  /** True once the session has been idle for ttlMs (by the injected clock). */
  isExpired(): boolean;
}

const DEFAULTS = {
  windowSize: 4,
  cooldownMs: 8_000,
  dedupeThreshold: 0.8,
  ttlMs: 30 * 60 * 1000,
} as const;

function tokenize(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

/** Jaccard similarity of the two texts' lowercase word sets. 0 when either has no words. */
export function tokenOverlap(a: string, b: string): number {
  const left = tokenize(a);
  const right = tokenize(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / (left.size + right.size - shared);
}

interface Sentence {
  text: string;
  startMs: number;
  endMs: number;
}

interface LastSignal {
  windowText: string;
  endMs: number;
}

export function createSession(options: SessionOptions = {}): DetectionSession {
  const windowSize = options.windowSize ?? DEFAULTS.windowSize;
  const cooldownMs = options.cooldownMs ?? DEFAULTS.cooldownMs;
  const dedupeThreshold = options.dedupeThreshold ?? DEFAULTS.dedupeThreshold;
  const ttlMs = options.ttlMs ?? DEFAULTS.ttlMs;
  const clock = options.clock ?? Date.now;
  if (!Number.isInteger(windowSize) || windowSize < 1) {
    throw new RangeError("windowSize must be a positive integer");
  }

  const sentences: Sentence[] = [];
  let last: LastSignal | null = null;
  let lastActivity = clock();

  function peek(windowText: string, endMs: number): { inCooldown: boolean; duplicate: boolean } {
    if (last === null) return { inCooldown: false, duplicate: false };
    return {
      inCooldown: endMs - last.endMs < cooldownMs,
      duplicate: tokenOverlap(windowText, last.windowText) > dedupeThreshold,
    };
  }

  function check(signal: DetectionSignal): SignalDecision {
    const { inCooldown, duplicate } = peek(signal.windowText, signal.endMs);
    // Dynamic signals ("now shift it right") modify something already shown, so they skip cooldown.
    if (inCooldown && signal.modeHint !== "dynamic") return { emit: false, reason: "cooldown" };
    if (duplicate) return { emit: false, reason: "duplicate" };
    return { emit: true };
  }

  return {
    addChunk(chunk) {
      lastActivity = clock();
      const text = chunk.text.trim();
      if (!chunk.isFinal || text === "") return;
      sentences.push({ text, startMs: chunk.startMs, endMs: chunk.endMs });
      if (sentences.length > windowSize) sentences.splice(0, sentences.length - windowSize);
    },

    getWindow() {
      if (sentences.length === 0) return null;
      return {
        windowText: sentences.map((s) => s.text).join(" "),
        startMs: Math.min(...sentences.map((s) => s.startMs)),
        endMs: Math.max(...sentences.map((s) => s.endMs)),
      };
    },

    peek,
    check,

    admit(signal) {
      const decision = check(signal);
      lastActivity = clock();
      if (decision.emit) last = { windowText: signal.windowText, endMs: signal.endMs };
      return decision;
    },

    isExpired() {
      return clock() - lastActivity >= ttlMs;
    },
  };
}
