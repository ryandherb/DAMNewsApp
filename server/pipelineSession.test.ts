// @vitest-environment node
import { describe, expect, it } from "vitest";
import { err, ok } from "../src/features/pipeline/result";
import type { GenerationAgent } from "../src/features/pipeline/generation";
import type { ServerEvent } from "../src/features/protocol";
import { createPipelineSession } from "./pipelineSession";
import { ECON_LINES, econSegments, offlineDeps } from "./testSupport";

function collector() {
  const events: ServerEvent[] = [];
  return { events, send: (e: ServerEvent) => void events.push(e) };
}

let ids = 0;
const newVisualId = () => `vis-${++ids}`;

describe("createPipelineSession", () => {
  it("turns spoken econ into one validated econ.graph visual, then status first on attach", async () => {
    const { deps } = offlineDeps();
    const session = createPipelineSession("s1", deps, { newVisualId });
    const { events, send } = collector();
    session.attach(send, undefined, false);
    for (const segment of econSegments()) session.addSegment(segment);
    await session.idle();
    session.close();

    expect(events.map((e) => e.type)).toEqual(["session.status", "visual.upsert"]);
    const upsert = events[1];
    expect(upsert?.type === "visual.upsert" && upsert.visual.filled.templateId).toBe("econ.graph");
    expect(upsert?.type === "visual.upsert" && upsert.visual.generator).toBe("demo");
    expect(events.map((e) => e.seq)).toEqual([1, 2]);
  });

  it("never logs transcript text", async () => {
    const { deps, lines } = offlineDeps();
    const session = createPipelineSession("s1", deps);
    session.attach(() => {}, undefined, false);
    for (const segment of econSegments()) session.addSegment(segment);
    await session.idle();
    session.close();

    expect(lines.length).toBeGreaterThan(0);
    const logged = lines.join("\n");
    for (const line of ECON_LINES) expect(logged).not.toContain(line);
  });

  it("ignores a revised segment with an id it has already seen", async () => {
    const { deps } = offlineDeps();
    const session = createPipelineSession("s1", deps);
    const { events, send } = collector();
    session.attach(send, undefined, false);
    for (const segment of econSegments()) session.addSegment(segment);
    for (const segment of econSegments()) session.addSegment({ ...segment, text: `${segment.text} again` });
    await session.idle();
    session.close();
    expect(events.filter((e) => e.type === "visual.upsert")).toHaveLength(1);
  });

  it("replays missed events to a reconnecting client, then a newer status", async () => {
    const { deps } = offlineDeps();
    const session = createPipelineSession("s1", deps, { newVisualId });
    session.attach(() => {}, undefined, false);
    session.detach();
    for (const segment of econSegments()) session.addSegment(segment);
    await session.idle();

    const { events, send } = collector();
    session.attach(send, 1, true);
    session.close();
    expect(events.map((e) => [e.type, e.seq])).toEqual([
      ["visual.upsert", 2],
      ["session.status", 3],
    ]);
    expect(events[1]?.type === "session.status" && events[1].resumed).toBe(true);
  });

  it("sends a snapshot of current visuals when the client is too far behind", async () => {
    const { deps } = offlineDeps();
    const session = createPipelineSession("s1", deps, { newVisualId, bufferSize: 1 });
    session.attach(() => {}, undefined, false);
    for (const segment of econSegments()) session.addSegment(segment);
    await session.idle();
    session.detach();
    session.attach(() => {}, 2, true); // pushes the buffer past the upsert

    const { events, send } = collector();
    session.attach(send, 0, true);
    session.close();
    expect(events.map((e) => e.type)).toEqual(["visual.upsert", "session.status"]);
    const seqs = events.map((e) => e.seq);
    expect(seqs[1]).toBeGreaterThan(seqs[0] ?? Infinity);
  });

  it("gives the Generation Agent one repair retry, then drops invalid output", async () => {
    let calls = 0;
    const generation: GenerationAgent = {
      label: "bad",
      async generate() {
        calls += 1;
        return ok({ payload: { nonsense: true }, generator: "model" });
      },
    };
    const { deps } = offlineDeps({ generation });
    const session = createPipelineSession("s1", deps);
    const { events, send } = collector();
    session.attach(send, undefined, false);
    for (const segment of econSegments()) session.addSegment(segment);
    await session.idle();
    session.close();
    expect(calls).toBe(2);
    expect(events.filter((e) => e.type === "visual.upsert")).toEqual([]);
  });

  it("aborts in-flight model calls when closed", async () => {
    let seen: AbortSignal | null = null;
    const generation: GenerationAgent = {
      label: "slow",
      generate(_input, signal) {
        seen = signal;
        return new Promise((resolve) => signal.addEventListener("abort", () => resolve(err({ kind: "aborted" }))));
      },
    };
    const { deps } = offlineDeps({ generation });
    const session = createPipelineSession("s1", deps);
    const { events, send } = collector();
    session.attach(send, undefined, false);
    for (const segment of econSegments()) session.addSegment(segment);
    while (seen === null) await new Promise((r) => setTimeout(r, 1));
    session.close();
    await session.idle();
    expect((seen as AbortSignal | null)?.aborted).toBe(true);
    expect(events.filter((e) => e.type === "visual.upsert")).toEqual([]);
    expect(session.isExpired()).toBe(true);
  });

  it("expires once detached for longer than the TTL", () => {
    const { deps } = offlineDeps();
    let now = 0;
    const session = createPipelineSession("s1", deps, { clock: () => now, detachedTtlMs: 1000 });
    session.attach(() => {}, undefined, false);
    now = 5000;
    expect(session.isExpired()).toBe(false);
    session.detach();
    now = 5999;
    expect(session.isExpired()).toBe(false);
    now = 6000;
    expect(session.isExpired()).toBe(true);
    session.close();
  });
});
