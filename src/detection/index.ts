// Public surface of the detection module. Everything else is internal.
//
// Server-side LLM pieces (llmClassifier, classifierFromEnv) are deliberately NOT exported here so
// importing this file never pulls the Anthropic SDK into a client bundle. Import them directly
// from "src/detection/llmClassifier" / "src/detection/classifierFromEnv" in server code.

export { createDetectionAgent } from "./agent";
export type { AgentConfig, AgentErrorEvent, AgentOptions, DetectionAgent } from "./agent";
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
