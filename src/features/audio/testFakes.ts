import { vi } from "vitest";
import type { AudioCaptureDeps } from "./audioCapture";

/** Deterministic stand-ins for the mic and Web Audio, for unit tests only. */

export class FakeTrack extends EventTarget {
  readyState: "live" | "ended" = "live";
  stop = vi.fn(() => {
    this.readyState = "ended";
  });
  /** The device went away (unplugged, permission revoked). */
  end() {
    this.readyState = "ended";
    this.dispatchEvent(new Event("ended"));
  }
}

export class FakeStream {
  readonly tracks = [new FakeTrack()];
  getTracks = () => this.tracks;
  getAudioTracks = () => this.tracks;
}

export class FakeNode {
  port = {
    onmessage: null as ((event: MessageEvent) => void) | null,
    close: vi.fn(),
  };
  disconnect = vi.fn();
  /** What the worklet would post: one frame of float samples. */
  emit(samples: number[]) {
    this.port.onmessage?.({ data: new Float32Array(samples) } as MessageEvent);
  }
}

export class FakeContext {
  state: AudioContextState = "suspended";
  source = { connect: vi.fn(), disconnect: vi.fn() };
  constructor(
    readonly sampleRate: number,
    private readonly rejectStreamSource = false,
  ) {}
  createMediaStreamSource = vi.fn(() => {
    if (this.rejectStreamSource) throw new DOMException("rate mismatch", "NotSupportedError");
    return this.source;
  });
  resume = vi.fn(async () => {
    this.state = "running";
  });
  close = vi.fn(async () => {
    this.state = "closed";
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export interface FakeMicOptions {
  /** Hold getUserMedia until `grant()` / `deny()` is called. */
  manualPermission?: boolean;
  /** Error getUserMedia rejects with. */
  denyWith?: DOMException;
  /** The browser can't run a 16 kHz context against this mic (Firefox). */
  deviceRate?: number;
}

export function fakeMic({ manualPermission = false, denyWith, deviceRate }: FakeMicOptions = {}) {
  const streams: FakeStream[] = [];
  const contexts: FakeContext[] = [];
  const nodes: FakeNode[] = [];
  let pending: ReturnType<typeof deferred<FakeStream>> | null = null;

  const deps: AudioCaptureDeps = {
    getUserMedia: async () => {
      if (denyWith) throw denyWith;
      const stream = new FakeStream();
      streams.push(stream);
      if (manualPermission) {
        pending = deferred<FakeStream>();
        await pending.promise;
      }
      return stream as unknown as MediaStream;
    },
    createContext: (options) => {
      const rate = options.sampleRate ?? deviceRate ?? 48_000;
      const mismatch = deviceRate !== undefined && options.sampleRate !== undefined && options.sampleRate !== deviceRate;
      const context = new FakeContext(rate, mismatch);
      contexts.push(context);
      return context as unknown as AudioContext;
    },
    loadWorklet: vi.fn(async () => {}),
    createNode: () => {
      const node = new FakeNode();
      nodes.push(node);
      return node as unknown as AudioWorkletNode;
    },
  };

  return {
    deps,
    streams,
    contexts,
    nodes,
    grant: () => pending?.resolve(streams.at(-1) ?? new FakeStream()),
    deny: (err: unknown) => pending?.reject(err),
    latestNode() {
      const node = nodes.at(-1);
      if (!node) throw new Error("no worklet node was created");
      return node;
    },
    /** True if every track the fake ever handed out has been stopped. */
    allTracksStopped: () => streams.every((s) => s.tracks.every((t) => t.stop.mock.calls.length > 0)),
  };
}
