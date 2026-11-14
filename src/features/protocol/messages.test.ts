import { describe, expect, it } from "vitest";
import examples from "../../../fixtures/pipeline/handoff-examples.json";
import {
  ClientMessageSchema,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  ServerEventSchema,
  parseMessage,
} from "./messages";

const sessionId = "6f1c1b1e-2a8b-4c7e-9d3f-0a1b2c3d4e5f";

describe("client messages", () => {
  it("accepts a session start and a transcript segment", () => {
    const start = { type: "session.start", protocolVersion: PROTOCOL_VERSION, sessionId, policyAck: true, resumeFromSeq: 3 };
    const segment = { type: "transcript.segment", id: "1-0", text: "demand shifts right", startMs: 0, endMs: 1200 };
    expect(parseMessage(ClientMessageSchema, JSON.stringify(start))).toEqual(start);
    expect(parseMessage(ClientMessageSchema, JSON.stringify(segment))).toEqual(segment);
  });

  it.each([
    ["invalid JSON", "{nope"],
    ["unknown type", JSON.stringify({ type: "visual.upsert" })],
    ["no policy acknowledgment", JSON.stringify({ type: "session.start", protocolVersion: PROTOCOL_VERSION, sessionId, policyAck: false })],
    ["wrong protocol version", JSON.stringify({ type: "session.start", protocolVersion: 999, sessionId, policyAck: true })],
    ["guessable session id", JSON.stringify({ type: "session.start", protocolVersion: PROTOCOL_VERSION, sessionId: "1", policyAck: true })],
    ["blank text", JSON.stringify({ type: "transcript.segment", id: "a", text: "   ", startMs: 0, endMs: 1 })],
    ["end before start", JSON.stringify({ type: "transcript.segment", id: "a", text: "x", startMs: 5, endMs: 1 })],
    ["NaN timestamp", '{"type":"transcript.segment","id":"a","text":"x","startMs":NaN,"endMs":1}'],
    ["oversized", JSON.stringify({ type: "transcript.segment", id: "a", text: "x".repeat(MAX_MESSAGE_BYTES), startMs: 0, endMs: 1 })],
  ])("rejects %s", (_name, raw) => {
    expect(parseMessage(ClientMessageSchema, raw)).toBeNull();
  });
});

describe("server events", () => {
  it("accepts every worked example as a visual.upsert", () => {
    for (const example of examples) {
      const event = {
        type: "visual.upsert",
        seq: 1,
        visual: {
          id: "vis-1",
          title: example.informationDecision.title,
          mode: example.informationDecision.mode,
          confidence: example.informationDecision.confidence,
          sourceSpan: example.informationDecision.sourceSpan,
          filled: example.filledTemplate,
          generator: "model",
        },
      };
      expect(parseMessage(ServerEventSchema, JSON.stringify(event)), example.name).not.toBeNull();
    }
  });

  it("rejects a payload that doesn't match its template", () => {
    const event = {
      type: "visual.upsert",
      seq: 1,
      visual: {
        id: "vis-1",
        title: "t",
        mode: "static",
        confidence: 0.9,
        sourceSpan: { startMs: 0, endMs: 1 },
        filled: { templateId: "math.formula", payload: { events: [] } },
        generator: "model",
      },
    };
    expect(parseMessage(ServerEventSchema, JSON.stringify(event))).toBeNull();
  });

  it("requires a positive integer seq", () => {
    expect(parseMessage(ServerEventSchema, JSON.stringify({ type: "visual.retract", seq: 0, id: "a" }))).toBeNull();
    expect(parseMessage(ServerEventSchema, JSON.stringify({ type: "visual.retract", seq: 1.5, id: "a" }))).toBeNull();
  });
});
