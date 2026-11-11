import type { Segment } from "../transcript/transcript";

/**
 * Where finalized transcript segments go after they're recognized.
 *
 * Today nothing is sent anywhere. When the backend exists, implement this
 * (e.g. over a WebSocket) and pass it to `useSpeechRecognition({ sink })`.
 *
 * Contract:
 * - `sendSegment` is called once for each new final segment, and again with
 *   the same `id` if the browser revises that segment. Treat it as an upsert
 *   keyed by `id`, so it's idempotent.
 * - Interim (in-progress) text is never sent.
 * - It must return quickly and must not throw: queue, batch, and retry inside
 *   the implementation. The hook catches anything thrown so a network problem
 *   can't stop the microphone, but it only logs it.
 */
export interface TranscriptSink {
  sendSegment(segment: Segment): void;
}
