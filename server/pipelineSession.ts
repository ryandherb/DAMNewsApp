// One lecture session on the server: transcript in, validated visuals out.
//
//   transcript.segment → Detection Agent → Information Agent → Generation Agent
//                      → validateTemplatePayload → visual.upsert (with seq)
//
// Knows nothing about WebSockets: the socket layer attaches a `send` function. Keeps
// a bounded buffer of recent events so a reconnecting client can resume by `seq`.
// Transcript text is never logged or stored; logs carry ids, outcomes and timings.

import type { Logger } from "pino";
// Import Detection modules directly: src/detection/index.ts also exports React components.
import { createDetectionAgent } from "../src/detection/agent";
import type { Classifier } from "../src/detection/classifier";
import type { DetectionSignal } from "../src/detection/contracts";
import { informationContextFromDetection } from "../src/features/pipeline/information/fromDetection";
import type { CurrentVisualSummary, InformationAgent, TranscriptSegment } from "../src/features/pipeline/information/types";
import type { GenerationAgent } from "../src/features/pipeline/generation";
import { validateTemplatePayload } from "../src/features/pipeline/templates/validate";
import type {
  LiveVisual,
  PipelineInfo,
  ServerEvent,
  TranscriptSegmentMessage,
  UnsequencedServerEvent,
} from "../src/features/protocol";

/** Segments kept for context. Detection's window is 4; a few spare cover revisions. */
const RECENT_SEGMENTS = 8;

export interface PipelineDeps {
  classifier: Classifier;
  information: InformationAgent;
  generation: GenerationAgent;
  /** Shown to the client in session.status. */
  info: PipelineInfo;
  logger: Logger;
}

export interface PipelineSessionOptions {
  /** Recent events kept for resume. Default 100. */
  bufferSize?: number;
  /** How long a session survives with no connection attached. Default 2 minutes. */
  detachedTtlMs?: number;
  /** Wall clock, ms. Default Date.now. */
  clock?: () => number;
  newVisualId?: () => string;
}

export type SendEvent = (event: ServerEvent) => void;

/** Watches a session's results, e.g. to save them. Never sees transcript text. */
export interface SessionObserver {
  onVisual(visual: LiveVisual): void;
  /** The session closed; `lectureMs` is the end of the last transcript segment. */
  onClose(lectureMs: number): void;
}

export interface PipelineSession {
  readonly id: string;
  /**
   * Connect a client. Replays what it missed since `resumeFromSeq` (or a snapshot of
   * the current visuals if that has left the buffer), then sends session.status.
   * `resumed` tells the client whether this session already existed.
   */
  attach(send: SendEvent, resumeFromSeq: number | undefined, resumed: boolean): void;
  detach(): void;
  addSegment(segment: TranscriptSegmentMessage): void;
  /** Resolves once every segment so far has gone all the way through. For tests. */
  idle(): Promise<void>;
  isExpired(): boolean;
  /** Abort in-flight model calls and stop. Idempotent. */
  close(): void;
  /** Set once per session (e.g. the lecture recorder). Later calls are ignored. */
  observe(observer: SessionObserver): boolean;
  /** Send a fresh session.status, e.g. to say whether the lecture is being saved. */
  announce(extra: { saving: boolean; detail?: string }): void;
}

interface StoredVisual {
  visual: LiveVisual;
  /** Lecture time of the last change, for the Information Agent's update window. */
  updatedAtMs: number;
  contentHash: string;
}

export function createPipelineSession(
  id: string,
  deps: PipelineDeps,
  options: PipelineSessionOptions = {},
): PipelineSession {
  const bufferSize = options.bufferSize ?? 100;
  const detachedTtlMs = options.detachedTtlMs ?? 2 * 60_000;
  const clock = options.clock ?? Date.now;
  const newVisualId = options.newVisualId ?? (() => `vis-${crypto.randomUUID()}`);
  const log = deps.logger.child({ sessionId: id });

  const abort = new AbortController();
  const visuals = new Map<string, StoredVisual>();
  const buffer: ServerEvent[] = [];
  const seenSegments = new Set<string>();
  // The last few segments as received, so the later stages see separate lines instead
  // of Detection's space-joined window. Bounded; ephemeral, never logged.
  const recentSegments: TranscriptSegment[] = [];
  let seq = 0;
  let send: SendEvent | null = null;
  let detachedAt: number | null = clock();
  let closed = false;
  let observer: SessionObserver | null = null;
  let lastSegmentEndMs = 0;
  let saving: { saving: boolean; detail?: string } | null = null;

  // Detection pushes run in order; at most one pipeline run at a time, and if
  // triggers pile up while one runs, only the newest is kept (it has the most
  // recent transcript, and the older ones would be stale by the time they ran).
  let pushChain: Promise<void> = Promise.resolve();
  let running: Promise<void> | null = null;
  let pending: DetectionSignal | null = null;

  const detection = createDetectionAgent({
    classifier: deps.classifier,
    onSignal: (signal) => {
      pending = signal;
      running ??= drain();
    },
    // AgentErrorEvent messages never contain transcript text.
    onError: (event) => log.warn({ stage: `detection.${event.stage}`, reason: event.message }, "detection error"),
  });

  function record(event: UnsequencedServerEvent): ServerEvent {
    seq += 1;
    const sequenced = { ...event, seq } as ServerEvent;
    buffer.push(sequenced);
    if (buffer.length > bufferSize) buffer.splice(0, buffer.length - bufferSize);
    return sequenced;
  }

  function emit(event: UnsequencedServerEvent): void {
    const sequenced = record(event);
    send?.(sequenced);
  }

  function eventsSince(afterSeq: number): ServerEvent[] {
    if (afterSeq >= seq) return [];
    const oldest = buffer[0]?.seq;
    if (oldest !== undefined && oldest <= afterSeq + 1) return buffer.filter((e) => e.seq > afterSeq);
    // The client is too far behind: re-send every current visual. upsert is
    // idempotent, so visuals it already has are simply replaced.
    return [...visuals.values()].map((v) => record({ type: "visual.upsert", visual: v.visual }));
  }

  function summaries(): CurrentVisualSummary[] {
    return [...visuals.values()].map(({ visual, updatedAtMs }) => ({
      id: visual.id,
      templateId: visual.filled.templateId,
      mode: visual.mode,
      title: visual.title,
      updatedAtMs,
    }));
  }

  async function drain(): Promise<void> {
    while (pending !== null && !closed) {
      const signal = pending;
      pending = null;
      try {
        await run(signal);
      } catch (error) {
        // Agents return typed results; reaching here is a bug. Log, keep the session.
        log.error({ err: error instanceof Error ? { name: error.name } : {} }, "pipeline run threw");
      }
    }
    running = null;
  }

  async function run(signal: DetectionSignal): Promise<void> {
    const started = clock();
    const outcome = (fields: Record<string, unknown>, msg: string) =>
      log.info({ signalId: signal.id, ms: clock() - started, ...fields }, msg);

    const context = informationContextFromDetection(signal, summaries(), signal.endMs, recentSegments);
    const decision = await deps.information.classify(context, abort.signal);
    if (!decision.ok) return outcome({ stage: "information", result: decision.error.kind }, "no visual");
    const { templateId, target } = decision.value;

    // On update, hand over the current content so the agent returns the whole payload.
    const current = target.action === "update" ? visuals.get(target.visualId)?.visual.filled : undefined;
    const input = { decision: decision.value, context, ...(current ? { existing: current } : {}) };
    let generated = await deps.generation.generate(input, abort.signal);
    if (!generated.ok) return outcome({ stage: "generation", result: generated.error.kind }, "no visual");
    let checked = validateTemplatePayload(templateId, generated.value.payload);
    if (!checked.ok) {
      // One repair retry, then drop (CLAUDE.md). Issue text can quote model output,
      // so only the count is logged.
      log.warn({ signalId: signal.id, stage: "validate", layer: checked.error.layer, issues: checked.error.issues.length }, "repairing");
      const repair = { issues: checked.error.issues };
      generated = await deps.generation.generate({ ...input, repair }, abort.signal);
      if (!generated.ok) return outcome({ stage: "generation", result: generated.error.kind }, "no visual");
      checked = validateTemplatePayload(templateId, generated.value.payload);
      if (!checked.ok) return outcome({ stage: "validate", result: "dropped", layer: checked.error.layer }, "no visual");
    }
    if (closed) return;

    const filled = checked.value;
    const contentHash = `${filled.templateId}:${JSON.stringify(filled.payload)}`;
    const existing = target.action === "update" ? visuals.get(target.visualId) : undefined;
    // Overlapping windows and retries can produce the same visual twice; skip it.
    for (const stored of visuals.values()) {
      if (stored.contentHash === contentHash && stored !== existing) {
        return outcome({ stage: "dedupe", result: "duplicate" }, "no visual");
      }
    }
    if (existing?.contentHash === contentHash) return outcome({ stage: "dedupe", result: "unchanged" }, "no visual");

    const visual: LiveVisual = {
      id: existing?.visual.id ?? newVisualId(),
      title: decision.value.title,
      mode: decision.value.mode,
      confidence: decision.value.confidence,
      sourceSpan: decision.value.sourceSpan,
      filled,
      generator: generated.value.generator,
    };
    visuals.set(visual.id, { visual, updatedAtMs: signal.endMs, contentHash });
    emit({ type: "visual.upsert", visual });
    observer?.onVisual(visual);
    outcome({ stage: "done", result: existing ? "updated" : "created", visualId: visual.id, templateId }, "visual sent");
  }

  return {
    id,

    attach(nextSend, resumeFromSeq, resumed) {
      send = null;
      detachedAt = null;
      for (const event of eventsSince(resumeFromSeq ?? 0)) nextSend(event);
      // Sent last, so it carries the newest seq.
      nextSend(record({ type: "session.status", state: "ready", resumed, pipeline: deps.info, ...(saving ?? {}) }));
      send = nextSend;
    },

    detach() {
      send = null;
      detachedAt = clock();
    },

    addSegment(segment) {
      if (closed) return;
      // The browser can revise a final segment (same id, new text). Detection's window
      // is append-only, so only the first version is used.
      if (seenSegments.has(segment.id)) return;
      seenSegments.add(segment.id);
      lastSegmentEndMs = Math.max(lastSegmentEndMs, segment.endMs);
      recentSegments.push({ text: segment.text, startMs: segment.startMs, endMs: segment.endMs });
      if (recentSegments.length > RECENT_SEGMENTS) recentSegments.splice(0, recentSegments.length - RECENT_SEGMENTS);
      const chunk = { sessionId: id, text: segment.text, startMs: segment.startMs, endMs: segment.endMs, isFinal: true };
      pushChain = pushChain.then(() => detection.push(chunk));
    },

    async idle() {
      await pushChain;
      while (running !== null) await running;
    },

    isExpired() {
      if (closed) return true;
      if (detachedAt !== null && clock() - detachedAt >= detachedTtlMs) return true;
      return detection.isExpired();
    },

    close() {
      if (closed) return;
      closed = true;
      send = null;
      pending = null;
      abort.abort();
      detection.close();
      observer?.onClose(lastSegmentEndMs);
    },

    observe(next) {
      if (observer !== null || closed) return false;
      observer = next;
      return true;
    },

    announce(extra) {
      if (closed) return;
      saving = extra;
      emit({ type: "session.status", state: "ready", resumed: false, pipeline: deps.info, ...extra });
    },
  };
}
