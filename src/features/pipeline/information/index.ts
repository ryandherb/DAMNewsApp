// Public surface of the Information Agent. The Anthropic adapter is deliberately
// not re-exported here: import it from "./anthropicModel" in server code only.
export { createHeuristicInformationAgent } from "./heuristicAgent";
export {
  createModelInformationAgent,
  type InformationModel,
  type ModelAgentOptions,
} from "./modelAgent";
export { informationContextFromDetection, type DetectionTrigger } from "./fromDetection";
export { INFORMATION_PROMPT_VERSION } from "./prompt.v1";
export * from "./types";
