export const PCM_CAPTURE_PROCESSOR = "pcm-capture";

/** Samples per message to the main thread: about 85 ms at 48 kHz, 256 ms at 16 kHz. */
export const WORKLET_FRAME_SIZE = 4096;

/**
 * Runs on the audio rendering thread. It only copies the mic's first channel
 * into fixed frames and transfers each one to the main thread. Chunking and
 * PCM conversion happen there (`utils/chunker.ts`), where they can be tested.
 *
 * Kept as plain JS source and loaded from a Blob URL, so it needs no bundler
 * support for worklets.
 */
const SOURCE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.frameSize = options.processorOptions.frameSize;
    this.frame = new Float32Array(this.frameSize);
    this.filled = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.frame[this.filled++] = channel[i];
        if (this.filled === this.frameSize) {
          this.port.postMessage(this.frame, [this.frame.buffer]);
          this.frame = new Float32Array(this.frameSize);
          this.filled = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor(${JSON.stringify(PCM_CAPTURE_PROCESSOR)}, PcmCaptureProcessor);
`;

export async function loadPcmCaptureWorklet(context: BaseAudioContext): Promise<void> {
  const url = URL.createObjectURL(new Blob([SOURCE], { type: "text/javascript" }));
  try {
    await context.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
