// The detection agent: feeds transcript chunks through session -> prefilter -> classifier ->
// validation, and emits validated DetectionSignals. It never throws from push() and fails
// closed: any error means "no signal", reported via onError (never with transcript text).

import type { Classifier, ClassifierInput, ClassifierOutput, Result, SignalRef } from "./classifier";
import {
  detectionSignalSchema,
  transcriptChunkSchema,
  type DetectionSignal,
  type TranscriptChunk,
} from "./contracts";
import { shouldEscalate } from "./prefilter";
import { createSession, type Clock, type SessionOptions } from "./session";

export interface AgentConfig extends Omit<SessionOptions, "clock"> {
  /** Minimum classifier confidence to emit a signal. Default 0.6. */
  confidenceThreshold?: number;
  /** Per-call classifier timeout in ms. Default 10000. */
  classifierTimeoutMs?: number;
}

export interface AgentErrorEvent {
  stage: "chunk" | "classifier" | "signal" | "on-signal" | "unexpected";
  /** Never contains transcript text. */
  message: string;
}

export interface AgentOptions {
  classifier: Classifier;
  onSignal: (signal: DetectionSignal) => void;
  onError?: (event: AgentErrorEvent) => void;
  clock?: Clock;
  config?: AgentConfig;
}

export interface DetectionAgent {
  /**
   * Feed one transcript chunk. The returned promise resolves once this chunk's processing is done
   * (including any classifier call) and never rejects. Callers may ignore it.
   */
  push(chunk: TranscriptChunk): Promise<void>;
  /** Abort in-flight classifier calls and ignore further chunks. */
  close(): void;
  /** True once the session has been idle past its TTL. */
  isExpired(): boolean;
}

const DEFAULT_THRESHOLD = 0.6;
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_REMEMBERED_SIGNALS = 8;
const MAX_KEYWORDS = 6;

// Verbs that signal the lecturer is modifying something already shown. During cooldown, only a
// chunk with one of these (and a prior signal to modify) is worth a classifier call, because a
// dynamic signal bypasses the cooldown. Not a prefilter rule: it only gates cooldown spend.
const DYNAMIC_CUE = /\b(shift\w*|move[sd]?|moving|add(s|ed|ing)?|change[sd]?|changing|extend\w*|raise[sd]?|lower(s|ed)?|increase[sd]?|decrease[sd]?|flip\w*|rotate\w*|replace\w*)\b/i;

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function uniqueKeywords(candidates: readonly string[], windowText: string): string[] {
  const haystack = windowText.toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const word = raw.trim();
    const key = word.toLowerCase();
    if (word === "" || word.length > 100 || seen.has(key) || !haystack.includes(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length === MAX_KEYWORDS) break;
  }
  return out;
}

export function createDetectionAgent(options: AgentOptions): DetectionAgent {
  const { classifier, onSignal, onError } = options;
  const threshold = options.config?.confidenceThreshold ?? DEFAULT_THRESHOLD;
  const timeoutMs = options.config?.classifierTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new RangeError("confidenceThreshold must be between 0 and 1");
  }
  const { confidenceThreshold: _t, classifierTimeoutMs: _c, ...sessionConfig } = options.config ?? {};
  const session = createSession({ ...sessionConfig, ...(options.clock ? { clock: options.clock } : {}) });
  const lifetime = new AbortController();

  const emitted: SignalRef[] = [];
  let counter = 0;
  let sessionId = "";
  let latestText = "";
  let closed = false;
  let pending = false;
  let running = false;
  let busy: Promise<void> = Promise.resolve();

  function report(stage: AgentErrorEvent["stage"], message: string): void {
    try {
      onError?.({ stage, message });
    } catch {
      // A throwing error handler must not break the pipeline.
    }
  }

  async function classify(input: ClassifierInput): Promise<Result<ClassifierOutput, string>> {
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(timeoutMs)]);
    // Race against abort so a classifier that ignores the signal still can't hang the agent.
    const aborted = new Promise<never>((_, reject) => {
      const fail = () => reject(new Error(lifetime.signal.aborted ? "aborted" : "timeout"));
      if (signal.aborted) fail();
      else signal.addEventListener("abort", fail, { once: true });
    });
    try {
      const result = await Promise.race([classifier.classify(input, signal), aborted]);
      if (!result.ok) return { ok: false, error: `${result.error.kind}: ${result.error.message}` };
      return { ok: true, value: result.value };
    } catch (err) {
      return { ok: false, error: messageOf(err) };
    }
  }

  async function processLatest(): Promise<void> {
    const window = session.getWindow();
    if (window === null) return;
    const onWindow = shouldEscalate(window.windowText);
    if (!onWindow.escalate) return;

    // Only act when the newest chunk itself adds something. Otherwise stale content still in the
    // window would re-trigger classification (and near-duplicate signals) on every later chunk.
    const onLatest = shouldEscalate(latestText);
    const mayModify = emitted.length > 0 && DYNAMIC_CUE.test(latestText);
    if (!onLatest.escalate && !mayModify) return;

    const status = session.peek(window.windowText, window.endMs);
    if (status.duplicate) return;
    if (status.inCooldown && !mayModify) return;

    const verdict = await classify({
      windowText: window.windowText,
      latestText,
      reasons: onWindow.reasons,
      recentSignals: emitted,
    });
    if (!verdict.ok) {
      report("classifier", verdict.error);
      return;
    }
    const out = verdict.value;
    if (!out.shouldVisualize || out.visualType === "none" || out.confidence < threshold) return;

    let followsSignalId: string | undefined;
    if (out.modeHint === "dynamic") {
      followsSignalId = out.followsSignalId ?? emitted.at(-1)?.id;
      if (followsSignalId === undefined || !emitted.some((s) => s.id === followsSignalId)) {
        report("signal", "dynamic signal does not follow a known signal; dropped");
        return;
      }
    }

    // Keep only classifier keywords that really occur in the window; if none do, fall back to the
    // prefilter's own matched words from the newest chunk (always exact substrings).
    const fromClassifier = uniqueKeywords(out.keywords, window.windowText);
    const keywords =
      fromClassifier.length > 0
        ? fromClassifier
        : uniqueKeywords(
            onLatest.matches.map((m) => latestText.slice(m.start, m.end)),
            window.windowText,
          );
    const id = `sig_${counter + 1}`;
    const candidate = {
      id,
      sessionId,
      windowText: window.windowText,
      confidence: out.confidence,
      subject: out.subject,
      visualType: out.visualType,
      modeHint: out.modeHint,
      keywords,
      ...(followsSignalId !== undefined ? { followsSignalId } : {}),
      startMs: window.startMs,
      endMs: window.endMs,
    };

    const parsed = detectionSignalSchema.safeParse(candidate);
    if (!parsed.success) {
      report("signal", `invalid signal: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      return;
    }
    if (!session.admit(parsed.data).emit) return;

    counter += 1;
    emitted.push({ id, subject: parsed.data.subject, visualType: parsed.data.visualType });
    if (emitted.length > MAX_REMEMBERED_SIGNALS) emitted.shift();
    try {
      onSignal(parsed.data);
    } catch (err) {
      report("on-signal", messageOf(err));
    }
  }

  async function drain(): Promise<void> {
    try {
      while (pending && !closed) {
        pending = false;
        try {
          await processLatest();
        } catch (err) {
          report("unexpected", messageOf(err));
        }
      }
    } finally {
      // Same tick as the loop check above, so a push can't slip in between and be lost.
      running = false;
    }
  }

  return {
    push(chunk) {
      try {
        if (closed) return Promise.resolve();
        const parsed = transcriptChunkSchema.safeParse(chunk);
        if (!parsed.success) {
          report("chunk", `invalid chunk: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
          return busy;
        }
        session.addChunk(parsed.data);
        if (!parsed.data.isFinal || parsed.data.text.trim() === "") return busy;
        sessionId = parsed.data.sessionId;
        latestText = parsed.data.text.trim();
        // At most one call in flight plus one pending rerun on the newest window: bounded work.
        pending = true;
        if (!running) {
          running = true;
          busy = drain();
        }
        return busy;
      } catch (err) {
        report("unexpected", messageOf(err));
        return Promise.resolve();
      }
    },
    close() {
      closed = true;
      lifetime.abort();
    },
    isExpired: () => session.isExpired(),
  };
}
