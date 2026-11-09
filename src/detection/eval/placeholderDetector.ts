import type { Detector } from "./types";

// Placeholder until the real detector exists: never triggers.
export const alwaysFalseDetector: Detector = () => ({
  triggered: false,
  subject: "other",
  visualType: "none",
  modeHint: "static",
});
