// The detection agent: feeds transcript chunks through session -> prefilter -> classifier ->
// validation, and emits validated DetectionSignals. It never throws from push() and fails
// closed: any error means "no signal", reported via onError (never with transcript text).

import { classifierOutputSchema, type Classifier, type ClassifierInput, type ClassifierOutput, type Result, type SignalRef } from "./classifier";
import {
  detectionSignalSchema,
  MAX_KEYWORD_LENGTH,
  MAX_KEYWORDS,
  transcriptChunkSchema,
  type DetectionSignal,
  type TranscriptChunk,
} from "./contracts";
import { shouldEscalate } from "./prefilter";
import { createSession, type Clock, type SessionOptions } from "./session";

export interface AgentConfig extends Omit<SessionOptions, "clock"> {
  /** Minimum classifier confidence to emit a signal. Default 0.6. */
  threshold?: number;
  /** Older name for `threshold`; `threshold` wins if both are set. */
  confidenceThreshold?: number;
  /** Per-call classifier timeout in ms. Default 10000. */
  classifierTimeoutMs?: number;
}

export interface AgentErrorEvent {
  stage: "chunk" | "classifier" | "signal" | "on-signal" | "unexpected";
  /** Never contains transcript text. */
  message: string;
}

export type TraceStage = "no-escalate" | "held" | "cooldown" | "duplicate" | "classifier-rejected" | "below-threshold" | "emitted";

/**
 * Diagnostic record of what the agent decided for one processed chunk. Opt-in via `onTrace`; it
 * carries transcript text, so never forward it to production logs.
 */
export interface AgentTrace {
  stage: TraceStage;
  windowText: string;
  /** Prefilter rule names that matched the window (empty when there is no window). */
  matchedRules: readonly string[];
  /** Present once the classifier returned a valid answer. */
  classification?: ClassifierOutput;
  confidence?: number;
}

export interface AgentOptions {
  classifier: Classifier;
  onSignal: (signal: DetectionSignal) => void;
  /** Default: one console.warn line per error. */
  onError?: (event: AgentErrorEvent) => void;
  /** Diagnostics only: called once per processed chunk. Behavior is identical when omitted. */
  onTrace?: (trace: AgentTrace) => void;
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
/** priorSignals: at most this many recent emitted signals... */
const MAX_PRIOR_SIGNALS = 3;
/** ...that ended within this much lecture time of the current window. */
const PRIOR_SIGNAL_WINDOW_MS = 60_000;

// Verbs that signal the lecturer is modifying something already shown. During cooldown, only a
// chunk with one of these (and a prior signal to modify) is worth a classifier call, because a
// dynamic signal bypasses the cooldown. Not a prefilter rule: it only gates cooldown spend.
const DYNAMIC_CUE = /\bwhat happens (if|when)\b|\b(shift\w*|move[sd]?|moving|add(s|ed|ing)?|change[sd]?|changing|extend\w*|raise[sd]?|lower(s|ed)?|increase[sd]?|decrease[sd]?|flip\w*|rotate\w*|replace\w*)\b/i;

// A chunk that stops mid-expression ("x squared plus y squared equals"): the rest is usually the
// next chunk ("seven"). Classifying now would describe half an equation, so hold for one chunk.
// A bare "is" after a pronoun ("that's all it is", "here it is") ends the sentence, so it is excluded.
const DANGLING_END = /\b(equals?|equal to|(?<!\b(?:it|that|this|what|there) )is|gives(?: us)?|plus|minus|times|over|divided by|to the(?: power(?: of)?)?|raised to)\s*[,.]?\s*$/i;

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function uniqueKeywords(candidates: readonly string[], windowText: string): string[] {
  const haystack = windowText.toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const word = raw.trim();
    const key = word.toLowerCase();
    if (word === "" || word.length > MAX_KEYWORD_LENGTH || seen.has(key) || !haystack.includes(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length === MAX_KEYWORDS) break;
  }
  return out;
}

export function createDetectionAgent(options: AgentOptions): DetectionAgent {
  const { classifier, onSignal } = options;
  const onError = options.onError ?? ((e: AgentErrorEvent) => console.warn(`[detection] ${e.stage}: ${e.message}`));
  const threshold = options.config?.threshold ?? options.config?.confidenceThreshold ?? DEFAULT_THRESHOLD;
  const timeoutMs = options.config?.classifierTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new RangeError("threshold must be between 0 and 1");
  }
  const { threshold: _th, confidenceThreshold: _t, classifierTimeoutMs: _c, ...sessionConfig } = options.config ?? {};
  const session = createSession({ ...sessionConfig, ...(options.clock ? { clock: options.clock } : {}) });
  const lifetime = new AbortController();

  const emitted: { ref: SignalRef; endMs: number }[] = [];
  let counter = 0;
  let sessionId = "";
  let latestText = "";
  /** The previous chunk was held because it ended mid-expression; process the next one regardless. */
  let held = false;
  let closed = false;
  let pending = false;
  let running = false;
  let busy: Promise<void> = Promise.resolve();

  function report(stage: AgentErrorEvent["stage"], message: string): void {
    try {
      onError({ stage, message });
    } catch {
      // A throwing error handler must not break the pipeline.
    }
  }

  function trace(stage: TraceStage, windowText: string, matchedRules: readonly string[], out?: ClassifierOutput): void {
    if (options.onTrace === undefined) return;
    try {
      options.onTrace({
        stage,
        windowText,
        matchedRules,
        ...(out !== undefined ? { classification: out, confidence: out.confidence } : {}),
      });
    } catch {
      // A throwing trace handler must not break the pipeline.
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
      // Classifier output is untrusted (an LLM, or a buggy implementation): re-validate it.
      const parsed = classifierOutputSchema.safeParse(result.value);
      if (!parsed.success) {
        return { ok: false, error: `invalid-output: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}` };
      }
      return { ok: true, value: parsed.data };
    } catch (err) {
      return { ok: false, error: messageOf(err) };
    }
  }

  /** The last 3 emitted signals that ended within 60 s of lecture time before `endMs`, oldest first. */
  function priorSignalsAt(endMs: number): SignalRef[] {
    return emitted
      .filter((e) => endMs - e.endMs <= PRIOR_SIGNAL_WINDOW_MS)
      .slice(-MAX_PRIOR_SIGNALS)
      .map((e) => e.ref);
  }

  async function processLatest(): Promise<void> {
    const window = session.getWindow();
    if (window === null) {
      trace("no-escalate", "", []);
      return;
    }
    const priorSignals = priorSignalsAt(window.endMs);
    const onWindow = shouldEscalate(window.windowText);
    if (!onWindow.escalate) {
      trace("no-escalate", window.windowText, onWindow.reasons);
      return;
    }

    // Only act when the newest chunk itself adds something. Otherwise stale content still in the
    // window would re-trigger classification (and near-duplicate signals) on every later chunk.
    const onLatest = shouldEscalate(latestText);
    const mayModify = priorSignals.length > 0 && DYNAMIC_CUE.test(latestText);
    const continuing = held;
    held = false;
    if (!onLatest.escalate && !mayModify && !continuing) {
      trace("no-escalate", window.windowText, onWindow.reasons);
      return;
    }
    // Hold at most one chunk, so latency stays bounded even if the next chunk also dangles.
    if (!continuing && onLatest.escalate && DANGLING_END.test(latestText)) {
      held = true;
      trace("held", window.windowText, onWindow.reasons);
      return;
    }

    const status = session.peek(window.windowText, window.endMs);
    if (status.duplicate) {
      trace("duplicate", window.windowText, onWindow.reasons);
      return;
    }
    if (status.inCooldown && !mayModify) {
      trace("cooldown", window.windowText, onWindow.reasons);
      return;
    }

    const verdict = await classify({
      windowText: window.windowText,
      latestText,
      reasons: onWindow.reasons,
      recentSignals: priorSignals,
    });
    if (!verdict.ok) {
      report("classifier", verdict.error);
      trace("classifier-rejected", window.windowText, onWindow.reasons);
      return;
    }
    const out = verdict.value;
    if (!out.shouldVisualize || out.visualType === "none") {
      trace("classifier-rejected", window.windowText, onWindow.reasons, out);
      return;
    }
    if (out.confidence < threshold) {
      trace("below-threshold", window.windowText, onWindow.reasons, out);
      return;
    }

    // A dynamic signal must modify one of the prior signals the classifier was shown. If it names
    // anything else (or there is nothing to modify), treat it as a fresh static visual instead.
    // An omitted id means "the most recent one", which is what "it" usually refers to.
    let modeHint = out.modeHint;
    let followsSignalId: string | undefined;
    if (modeHint === "dynamic") {
      const target = out.followsSignalId ?? priorSignals.at(-1)?.id;
      if (target !== undefined && priorSignals.some((s) => s.id === target)) followsSignalId = target;
      else modeHint = "static";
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
      modeHint,
      keywords,
      ...(followsSignalId !== undefined ? { followsSignalId } : {}),
      startMs: window.startMs,
      endMs: window.endMs,
    };

    const parsed = detectionSignalSchema.safeParse(candidate);
    if (!parsed.success) {
      report("signal", `invalid signal: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      trace("classifier-rejected", window.windowText, onWindow.reasons, out);
      return;
    }
    const admission = session.admit(parsed.data);
    if (!admission.emit) {
      trace(admission.reason, window.windowText, onWindow.reasons, out);
      return;
    }

    counter += 1;
    emitted.push({ ref: { id, subject: parsed.data.subject, visualType: parsed.data.visualType }, endMs: parsed.data.endMs });
    if (emitted.length > MAX_PRIOR_SIGNALS) emitted.shift();
    trace("emitted", window.windowText, onWindow.reasons, out);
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
