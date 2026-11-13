// Public surface of the detection module. Everything else is internal.
//
// Server-side LLM pieces (llmClassifier, classifierFromEnv) are deliberately NOT exported here so
// importing this file never pulls server-only LLM code into a client bundle. Import them directly
// from "src/detection/llmClassifier" / "src/detection/classifierFromEnv" in server code, and the Vite
// dev-server plugin from "src/detection/devPlugin" in vite.config.ts.

export { createDetectionAgent } from "./agent";
export type { AgentConfig, AgentErrorEvent, AgentOptions, AgentTrace, DetectionAgent, TraceStage } from "./agent";
export { createRulesClassifier } from "./rulesClassifier";
export type { Classifier, ClassifierInput, ClassifierOutput, ClassifierError, SignalRef } from "./classifier";
export {
  detectionSignalSchema,
  modeHintSchema,
  subjectSchema,
  transcriptChunkSchema,
  visualTypeSchema,
} from "./contracts";
export type { DetectionSignal, ModeHint, Subject, TranscriptChunk, VisualType } from "./contracts";
export { DETECTION_API_BASE } from "./apiBase";
export { useDetection } from "./client/useDetection";
export type { DetectionSegment, DetectionState } from "./client/useDetection";
export { DetectionLegend, DetectionSignals, DetectionText, detectionRuns } from "./client/DetectionText";
