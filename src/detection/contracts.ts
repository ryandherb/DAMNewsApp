import { z } from "zod";

// TODO(provisional): these contracts are NOT agreed with teammates yet. Keep them in
// this one file until they are; expect field names and bounds to change. Once agreed,
// move to shared/ with the rest of the protocol and bump schemaVersion if breaking.

const MAX_TEXT_LENGTH = 10_000;
const MAX_ID_LENGTH = 128;

const idSchema = z.string().min(1).max(MAX_ID_LENGTH);
const msSchema = z.number().finite().nonnegative();

export const transcriptChunkSchema = z
  .object({
    sessionId: idSchema,
    text: z.string().max(MAX_TEXT_LENGTH),
    startMs: msSchema,
    endMs: msSchema,
    isFinal: z.boolean(),
  })
  .refine((chunk) => chunk.endMs >= chunk.startMs, {
    message: "endMs must be >= startMs",
    path: ["endMs"],
  });
export type TranscriptChunk = z.infer<typeof transcriptChunkSchema>;

export const subjectSchema = z.enum(["math", "econ", "history", "other"]);
export type Subject = z.infer<typeof subjectSchema>;

export const visualTypeSchema = z.enum(["formula", "graph", "timeline", "none"]);
export type VisualType = z.infer<typeof visualTypeSchema>;

/** "dynamic" = the lecturer is changing or extending something already shown ("now shift it right"). */
export const modeHintSchema = z.enum(["static", "dynamic"]);
export type ModeHint = z.infer<typeof modeHintSchema>;

const MAX_KEYWORDS = 6;
const MAX_KEYWORD_LENGTH = 100;

export const detectionSignalSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    windowText: z.string().max(MAX_TEXT_LENGTH),
    confidence: z.number().finite().min(0).max(1),
    subject: subjectSchema,
    visualType: visualTypeSchema,
    modeHint: modeHintSchema,
    /** Exact words from windowText that triggered the signal. */
    keywords: z.array(z.string().min(1).max(MAX_KEYWORD_LENGTH)).max(MAX_KEYWORDS),
    /** Set iff modeHint is "dynamic": the id of the signal being modified. */
    followsSignalId: idSchema.optional(),
    startMs: msSchema,
    endMs: msSchema,
  })
  .refine((signal) => signal.endMs >= signal.startMs, {
    message: "endMs must be >= startMs",
    path: ["endMs"],
  })
  .refine((signal) => (signal.modeHint === "dynamic") === (signal.followsSignalId !== undefined), {
    message: "followsSignalId is required when modeHint is dynamic, and forbidden otherwise",
    path: ["followsSignalId"],
  })
  .refine(
    (signal) => {
      const haystack = signal.windowText.toLowerCase();
      return signal.keywords.every((keyword) => haystack.includes(keyword.toLowerCase()));
    },
    { message: "every keyword must occur in windowText", path: ["keywords"] },
  );
export type DetectionSignal = z.infer<typeof detectionSignalSchema>;
