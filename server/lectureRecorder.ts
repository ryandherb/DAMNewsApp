// Saves one lecture while it runs: checks who the student is and that the class is
// theirs, creates the lecture row, then saves each visual the pipeline sends. Visuals
// that arrive before those checks finish are held and saved once they pass.
//
// Saving is best effort: a database problem never stops the live lecture, it only
// means this lecture isn't saved, and the student is told so (session.status).

import type { Logger } from "pino";
import type { LiveVisual } from "../src/features/protocol";
import type { LectureStore } from "./lectureStore";

export type RecorderState =
  | { saving: true }
  | { saving: false; reason: "invalid-login" | "not-your-class" | "usage-limit" | "unavailable" };

/** What the student sees when a lecture isn't being saved. Short and user-safe. */
export const NOT_SAVING_DETAIL: Record<Extract<RecorderState, { saving: false }>["reason"], string> = {
  "invalid-login": "Not saving: sign in again to save this lecture.",
  "not-your-class": "Not saving: this class wasn't found in your account.",
  "usage-limit": "Not saving: this month's free lecture hours are used up.",
  unavailable: "Not saving: the database couldn't be reached.",
};

export interface LectureRecorder {
  /** Settles once the checks are done. Never rejects. */
  readonly ready: Promise<RecorderState>;
  onVisual(visual: LiveVisual): void;
  /** Marks the lecture complete. `lectureMs` is how far into the lecture it got. */
  close(lectureMs: number): void;
  /** Resolves when every write so far has finished. For tests. */
  idle(): Promise<void>;
}

export function createLectureRecorder(input: {
  store: LectureStore;
  logger: Logger;
  sessionId: string;
  token: string;
  classId: string;
  clock?: () => number;
}): LectureRecorder {
  const { store, sessionId } = input;
  const clock = input.clock ?? Date.now;
  const log = input.logger.child({ sessionId });
  let userId: string | null = null;
  let held: LiveVisual[] = [];
  let state: RecorderState | null = null;
  let writes: Promise<unknown> = Promise.resolve();

  const save = (visual: LiveVisual) => {
    if (userId === null) return;
    const uid = userId;
    writes = writes.then(async () => {
      const result = await store.saveVisual({ sessionId, userId: uid, visual });
      if (result.ok) log.info({ visualId: visual.id }, "visual saved");
      else log.warn({ visualId: visual.id, reason: result.error }, "visual not saved");
    });
  };

  const ready = (async (): Promise<RecorderState> => {
    try {
      const user = await store.verifyUser(input.token);
      if (!user.ok) return { saving: false, reason: "invalid-login" };
      const owns = await store.ownsClass(user.value, input.classId);
      if (!owns.ok) return { saving: false, reason: "unavailable" };
      if (!owns.value) return { saving: false, reason: "not-your-class" };
      const allowed = await store.canStart(user.value);
      if (!allowed.ok) return { saving: false, reason: "unavailable" };
      if (!allowed.value) return { saving: false, reason: "usage-limit" };
      // The client only connects after the student pressed Start listening, which
      // sends policyAck; the server requires that ack before any session exists.
      const started = await store.startLecture({
        sessionId,
        userId: user.value,
        classId: input.classId,
        consentAt: new Date(clock()).toISOString(),
      });
      if (!started.ok) return { saving: false, reason: "unavailable" };
      userId = user.value;
      return { saving: true };
    } catch {
      return { saving: false, reason: "unavailable" };
    }
  })().then((result) => {
    state = result;
    log.info({ saving: result.saving, ...(result.saving ? {} : { reason: result.reason }) }, "lecture recording");
    const pending = held;
    held = [];
    if (result.saving) for (const visual of pending) save(visual);
    return result;
  });

  return {
    ready,
    onVisual(visual) {
      if (state === null) {
        // Keep only the newest version of each visual while waiting.
        held = [...held.filter((v) => v.id !== visual.id), visual];
        return;
      }
      if (state.saving) save(visual);
    },
    async idle() {
      await ready;
      let current: Promise<unknown>;
      do {
        current = writes;
        await current;
      } while (current !== writes);
    },
    close(lectureMs) {
      void ready.then((result) => {
        if (!result.saving) return;
        writes = writes.then(async () => {
          const ended = await store.endLecture({
            sessionId,
            endedAt: new Date(clock()).toISOString(),
            durationMs: lectureMs,
          });
          if (!ended.ok) log.warn({ reason: ended.error }, "lecture not marked complete");
        });
      });
    },
  };
}
