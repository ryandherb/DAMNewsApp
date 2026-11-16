import { z } from "zod";
import {
  EconGraphPayloadSchema,
  HistoryTimelinePayloadSchema,
  MathFormulaPayloadSchema,
  MathGraphPayloadSchema,
  ModeSchema,
} from "../pipeline/templates/schema";

// The WebSocket protocol between the Front End and the pipeline server. Pure TS +
// zod so both sides import the same schemas; moves to shared/ with the workspaces.
//
// The client sends transcript in and receives finished visuals out. It never sees
// Detection signals or Information decisions.
//
// Bump PROTOCOL_VERSION on any breaking change.

export const PROTOCOL_VERSION = 1;

/** WebSocket path on the server (and on the Vite dev proxy). */
export const LIVE_SOCKET_PATH = "/ws";

/** Largest message either side accepts, in bytes. */
export const MAX_MESSAGE_BYTES = 64 * 1024;

const MAX_SEGMENT_TEXT = 10_000;
const ms = z.number().nonnegative();

/** Client-chosen session id; a UUID, so it can't be guessed. */
export const SessionIdSchema = z.uuid();

// ---- Client → server -------------------------------------------------------

export const SessionStartSchema = z.object({
  type: z.literal("session.start"),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  sessionId: SessionIdSchema,
  /** The user acknowledged the recording policy. Checked server-side. */
  policyAck: z.literal(true),
  /** Last server `seq` this client applied, to resume after a reconnect. */
  resumeFromSeq: z.number().int().nonnegative().optional(),
  /**
   * Supabase access token. When the server has database keys, it verifies the token
   * and, with `classId`, saves this lecture and its visuals to that class.
   */
  token: z.string().min(1).max(4096).optional(),
  /** The class (classes.id) this lecture belongs to. Only used with `token`. */
  classId: z.uuid().optional(),
});

/**
 * One finalized transcript segment. Ephemeral: the server never logs or stores it.
 * Times are lecture time in ms, from the start of the session.
 */
export const TranscriptSegmentMessageSchema = z
  .object({
    type: z.literal("transcript.segment"),
    id: z.string().min(1).max(128),
    text: z.string().trim().min(1).max(MAX_SEGMENT_TEXT),
    startMs: ms,
    endMs: ms,
  })
  .refine((m) => m.endMs >= m.startMs, { path: ["endMs"], message: "endMs must be >= startMs" });

export const SessionEndSchema = z.object({ type: z.literal("session.end") });

export const ClientMessageSchema = z.union([
  SessionStartSchema,
  TranscriptSegmentMessageSchema,
  SessionEndSchema,
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type SessionStart = z.infer<typeof SessionStartSchema>;
export type TranscriptSegmentMessage = z.infer<typeof TranscriptSegmentMessageSchema>;

// ---- Server → client -------------------------------------------------------

/** A validated filled template: the same shapes as `FilledTemplate`. */
export const FilledTemplateSchema = z.discriminatedUnion("templateId", [
  z.object({ templateId: z.literal("math.formula"), payload: MathFormulaPayloadSchema }),
  z.object({ templateId: z.literal("math.graph"), payload: MathGraphPayloadSchema }),
  z.object({ templateId: z.literal("econ.graph"), payload: EconGraphPayloadSchema }),
  z.object({ templateId: z.literal("history.timeline"), payload: HistoryTimelinePayloadSchema }),
]);

export const LiveVisualSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().min(1).max(80),
  mode: ModeSchema,
  confidence: z.number().min(0).max(1),
  sourceSpan: z.object({ startMs: ms, endMs: ms }),
  filled: FilledTemplateSchema,
  /**
   * "demo": the Generation Agent is the placeholder stub, so the content is a fixed
   * example, not what the lecturer said. The UI must say so.
   */
  generator: z.enum(["model", "demo"]),
});
export type LiveVisual = z.infer<typeof LiveVisualSchema>;

/** Which implementation each stage is using, for the status line and debugging. */
export const PipelineInfoSchema = z.object({
  detection: z.string().max(80),
  information: z.string().max(80),
  generation: z.string().max(80),
});
export type PipelineInfo = z.infer<typeof PipelineInfoSchema>;

const seq = z.number().int().positive();

export const ServerEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("session.status"),
    seq,
    state: z.enum(["ready", "error"]),
    /** True when this connection picked up an existing session. */
    resumed: z.boolean(),
    pipeline: PipelineInfoSchema.optional(),
    /** Short, user-safe reason when state is "error". */
    detail: z.string().max(200).optional(),
    /**
     * Whether this lecture's visuals are being saved to the student's class.
     * Absent when the server has no database configured.
     */
    saving: z.boolean().optional(),
  }),
  z.object({ type: z.literal("visual.upsert"), seq, visual: LiveVisualSchema }),
  z.object({ type: z.literal("visual.retract"), seq, id: z.string().min(1).max(100) }),
]);
export type ServerEvent = z.infer<typeof ServerEventSchema>;

/** A server event before the session assigns its `seq`. */
export type UnsequencedServerEvent = ServerEvent extends infer E
  ? E extends ServerEvent
    ? Omit<E, "seq">
    : never
  : never;

/** WebSocket close codes in the private range (4000–4999), so both sides agree. */
export const CloseCodes = {
  /** Another connection took over this session (e.g. a second tab). */
  replaced: 4000,
  /** A message failed validation or the client broke the protocol. */
  protocolError: 4001,
  /** Too many messages, connections, or sessions. */
  rateLimited: 4002,
  /** The server is shutting down; reconnect later. */
  shuttingDown: 4003,
} as const;

/**
 * Parses one raw WebSocket message. Returns null for anything that isn't valid
 * JSON matching the schema, so callers never handle untrusted shapes.
 */
export function parseMessage<T>(schema: z.ZodType<T>, raw: string): T | null {
  if (raw.length > MAX_MESSAGE_BYTES) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
