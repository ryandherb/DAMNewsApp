/** One chunk of mono microphone audio, ready to stream to the server. */
export interface AudioChunk {
  /** 0, 1, 2, … within one capture run. A gap means a chunk was lost. */
  seq: number;
  /** Samples per second of `samples` (16 000 when the browser allows it). */
  sampleRate: number;
  /** Offset of the first sample from the start of capture, from the sample count. */
  startMs: number;
  durationMs: number;
  /** 16-bit signed PCM, mono. */
  samples: Int16Array;
}

export type CaptureError =
  | "unsupported"
  | "permission-denied"
  | "no-microphone"
  | "mic-busy"
  | "mic-lost"
  | "failed";

export type CaptureResult = { ok: true } | { ok: false; error: CaptureError | "aborted" };
