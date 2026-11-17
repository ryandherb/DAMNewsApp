import {
  PCM_CAPTURE_PROCESSOR,
  WORKLET_FRAME_SIZE,
  loadPcmCaptureWorklet,
} from "./pcmCaptureWorklet";
import type { AudioChunk, CaptureError, CaptureResult } from "./types";
import { type Chunker, DEFAULT_CHUNK_MS, createChunker } from "./utils/chunker";

/** Speech recognizers expect 16 kHz; asking the browser to resample saves bandwidth. */
const PREFERRED_SAMPLE_RATE = 16_000;

const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  video: false,
};

/** Browser APIs, injectable so tests can run without a microphone. */
export interface AudioCaptureDeps {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
  createContext(options: AudioContextOptions): AudioContext;
  loadWorklet(context: AudioContext): Promise<void>;
  createNode(context: AudioContext, options: AudioWorkletNodeOptions): AudioWorkletNode;
}

export interface AudioCaptureOptions {
  /** Receives each chunk as it fills. Chunks aren't kept after this returns. */
  onChunk: (chunk: AudioChunk) => void;
  /** Called when capture stops on its own, e.g. the mic is unplugged. */
  onError?: (error: CaptureError) => void;
  /** 1000–3000. Defaults to 2000. */
  chunkMs?: number;
  deps?: AudioCaptureDeps;
}

export function isAudioCaptureSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof AudioContext !== "undefined" &&
    typeof AudioWorkletNode !== "undefined"
  );
}

export const browserDeps: AudioCaptureDeps = {
  getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
  createContext: (options) => new AudioContext(options),
  loadWorklet: loadPcmCaptureWorklet,
  createNode: (context, options) => new AudioWorkletNode(context, PCM_CAPTURE_PROCESSOR, options),
};

function classify(err: unknown): CaptureError {
  const name = err instanceof Error || err instanceof DOMException ? err.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "permission-denied";
    case "NotFoundError":
    case "OverconstrainedError":
      return "no-microphone";
    case "NotReadableError":
    case "AbortError":
      return "mic-busy";
    default:
      return "failed";
  }
}

interface Graph {
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
}

/**
 * Owns the microphone for one capture run: the MediaStream, an AudioContext
 * and the PCM worklet. Plain TypeScript, outside React's render cycle; the
 * `useAudioCapture` hook wraps it.
 *
 * `stop()` always releases the mic, including when it's called while
 * `start()` is still waiting for permission.
 */
export class AudioCapture {
  private readonly deps: AudioCaptureDeps;
  private readonly chunkMs: number;
  private readonly onChunk: (chunk: AudioChunk) => void;
  private readonly onError: ((error: CaptureError) => void) | undefined;

  /** Bumped by every start and stop, so a start that resolves late can tell it was cancelled. */
  private generation = 0;
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | null = null;
  private chunker: Chunker | null = null;
  private running = false;

  constructor({ onChunk, onError, chunkMs = DEFAULT_CHUNK_MS, deps = browserDeps }: AudioCaptureOptions) {
    this.onChunk = onChunk;
    this.onError = onError;
    this.chunkMs = chunkMs;
    this.deps = deps;
  }

  get capturing(): boolean {
    return this.running;
  }

  async start(): Promise<CaptureResult> {
    if (this.running) return { ok: true };
    this.release();
    const generation = ++this.generation;

    let stream: MediaStream;
    try {
      stream = await this.deps.getUserMedia(MIC_CONSTRAINTS);
    } catch (err) {
      return generation === this.generation ? { ok: false, error: classify(err) } : { ok: false, error: "aborted" };
    }
    if (generation !== this.generation) {
      stopTracks(stream);
      return { ok: false, error: "aborted" };
    }
    this.stream = stream;

    try {
      const graph = await this.openGraph(stream, generation);
      if (!graph) return { ok: false, error: "aborted" };
      const { context, source, node } = graph;

      const chunker = createChunker({
        sampleRate: context.sampleRate,
        chunkMs: this.chunkMs,
        onChunk: (chunk) => this.deliver(chunk),
      });
      this.chunker = chunker;
      node.port.onmessage = (event: MessageEvent<unknown>) => {
        if (event.data instanceof Float32Array) chunker.push(event.data);
      };
      source.connect(node);

      for (const track of stream.getAudioTracks()) {
        track.addEventListener("ended", this.handleTrackEnded);
      }
      if (context.state === "suspended") await context.resume();
      if (generation !== this.generation) return { ok: false, error: "aborted" };

      this.running = true;
      return { ok: true };
    } catch (err) {
      if (generation !== this.generation) return { ok: false, error: "aborted" };
      console.error("Audio capture failed to start", err);
      this.release();
      return { ok: false, error: "failed" };
    }
  }

  /** Releases the mic. Sends any buffered audio as a last, shorter chunk first. */
  stop(): void {
    this.generation++;
    if (this.running) this.chunker?.flush();
    this.release();
  }

  private handleTrackEnded = () => {
    if (!this.running) return;
    this.stop();
    this.onError?.("mic-lost");
  };

  private deliver(chunk: AudioChunk) {
    try {
      this.onChunk(chunk);
    } catch (err) {
      console.error("Audio chunk consumer threw; the chunk was dropped", err);
    }
  }

  /**
   * Tries a 16 kHz context first. Firefox can't connect a mic stream to a
   * context at a different rate than the device, so it falls back to the
   * device rate (the chunk's `sampleRate` says which one was used).
   */
  private async openGraph(stream: MediaStream, generation: number): Promise<Graph | null> {
    try {
      return await this.buildGraph(stream, generation, { sampleRate: PREFERRED_SAMPLE_RATE });
    } catch (err) {
      if (generation !== this.generation) return null;
      this.teardownGraph();
      if (!(err instanceof DOMException && err.name === "NotSupportedError")) throw err;
      return await this.buildGraph(stream, generation, {});
    }
  }

  private async buildGraph(
    stream: MediaStream,
    generation: number,
    options: AudioContextOptions,
  ): Promise<Graph | null> {
    const context = this.deps.createContext(options);
    this.context = context;
    await this.deps.loadWorklet(context);
    if (generation !== this.generation) return null;

    const source = context.createMediaStreamSource(stream);
    this.source = source;
    const node = this.deps.createNode(context, {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      processorOptions: { frameSize: WORKLET_FRAME_SIZE },
    });
    this.node = node;
    return { context, source, node };
  }

  private release() {
    this.running = false;
    this.chunker = null;
    this.teardownGraph();
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.removeEventListener("ended", this.handleTrackEnded);
      }
      stopTracks(this.stream);
      this.stream = null;
    }
  }

  private teardownGraph() {
    if (this.node) {
      this.node.port.onmessage = null;
      this.node.port.close();
      this.node.disconnect();
      this.node = null;
    }
    this.source?.disconnect();
    this.source = null;
    const context = this.context;
    this.context = null;
    if (!context || context.state === "closed") return;
    context.close().catch((err: unknown) => console.warn("AudioContext failed to close", err));
  }
}

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}
