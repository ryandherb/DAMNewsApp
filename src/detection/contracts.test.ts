import { describe, expect, it } from "vitest";
import {
  detectionSignalSchema,
  transcriptChunkSchema,
  type DetectionSignal,
  type TranscriptChunk,
} from "./contracts";

const validChunk: TranscriptChunk = {
  sessionId: "s1",
  text: "y equals x squared",
  startMs: 1000,
  endMs: 2500,
  isFinal: true,
};

const validSignal: DetectionSignal = {
  id: "sig-1",
  sessionId: "s1",
  windowText: "y equals x squared",
  confidence: 0.8,
  subject: "math",
  visualType: "formula",
  modeHint: "static",
  keywords: ["equals", "squared"],
  startMs: 1000,
  endMs: 2500,
};

describe("transcriptChunkSchema", () => {
  it("round-trips a valid chunk", () => {
    const parsed = transcriptChunkSchema.parse(JSON.parse(JSON.stringify(validChunk)));
    expect(parsed).toEqual(validChunk);
  });

  it.each<[string, unknown]>([
    ["missing field", { ...validChunk, isFinal: undefined }],
    ["empty sessionId", { ...validChunk, sessionId: "" }],
    ["wrong type", { ...validChunk, text: 42 }],
    ["negative startMs", { ...validChunk, startMs: -1 }],
    ["NaN endMs", { ...validChunk, endMs: Number.NaN }],
    ["Infinity endMs", { ...validChunk, endMs: Number.POSITIVE_INFINITY }],
    ["endMs before startMs", { ...validChunk, startMs: 5, endMs: 1 }],
    ["oversized text", { ...validChunk, text: "a".repeat(10_001) }],
    ["not an object", "chunk"],
  ])("rejects %s", (_name, input) => {
    expect(transcriptChunkSchema.safeParse(input).success).toBe(false);
  });
});

describe("detectionSignalSchema", () => {
  it("round-trips a valid signal", () => {
    const parsed = detectionSignalSchema.parse(JSON.parse(JSON.stringify(validSignal)));
    expect(parsed).toEqual(validSignal);
  });

  it.each(["formula", "graph", "timeline", "none"] as const)("accepts visualType %s", (visualType) => {
    expect(detectionSignalSchema.safeParse({ ...validSignal, visualType }).success).toBe(true);
  });

  it.each(["math", "econ", "history", "other"] as const)("accepts subject %s", (subject) => {
    expect(detectionSignalSchema.safeParse({ ...validSignal, subject }).success).toBe(true);
  });

  it("accepts a dynamic signal that follows another", () => {
    const dynamic = { ...validSignal, modeHint: "dynamic", followsSignalId: "sig-0" };
    expect(detectionSignalSchema.parse(dynamic)).toEqual(dynamic);
  });

  it("matches keywords case-insensitively and allows none", () => {
    expect(detectionSignalSchema.safeParse({ ...validSignal, keywords: ["Y EQUALS"] }).success).toBe(true);
    expect(detectionSignalSchema.safeParse({ ...validSignal, keywords: [] }).success).toBe(true);
  });

  it.each<[string, unknown]>([
    ["unknown visualType", { ...validSignal, visualType: "table" }],
    ["unknown subject", { ...validSignal, subject: "physics" }],
    ["unknown modeHint", { ...validSignal, modeHint: "live" }],
    ["old hintedType only", { ...validSignal, visualType: undefined, hintedType: "formula" }],
    ["more than 6 keywords", { ...validSignal, windowText: "a b c d e f g", keywords: ["a", "b", "c", "d", "e", "f", "g"] }],
    ["empty keyword", { ...validSignal, keywords: [""] }],
    ["keyword not in windowText", { ...validSignal, keywords: ["integral"] }],
    ["dynamic without followsSignalId", { ...validSignal, modeHint: "dynamic" }],
    ["static with followsSignalId", { ...validSignal, followsSignalId: "sig-0" }],
    ["empty followsSignalId", { ...validSignal, modeHint: "dynamic", followsSignalId: "" }],
    ["confidence above 1", { ...validSignal, confidence: 1.01 }],
    ["confidence below 0", { ...validSignal, confidence: -0.1 }],
    ["NaN confidence", { ...validSignal, confidence: Number.NaN }],
    ["missing id", { ...validSignal, id: undefined }],
    ["endMs before startMs", { ...validSignal, startMs: 9, endMs: 3 }],
    ["oversized windowText", { ...validSignal, windowText: "a".repeat(10_001) }],
    ["null", null],
  ])("rejects %s", (_name, input) => {
    expect(detectionSignalSchema.safeParse(input).success).toBe(false);
  });
});
