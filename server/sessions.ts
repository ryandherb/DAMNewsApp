// Every live PipelineSession, keyed by the client's session id. Bounded, and swept
// on a timer so sessions whose client never came back are closed.

import type { Logger } from "pino";
import { createPipelineSession, type PipelineDeps, type PipelineSession, type PipelineSessionOptions } from "./pipelineSession";

export interface SessionRegistryOptions {
  /** Default 100. */
  maxSessions?: number;
  /** How often expired sessions are closed. Default 30 s. */
  sweepIntervalMs?: number;
  session?: PipelineSessionOptions;
}

export interface SessionRegistry {
  /** The existing session (`created: false`) or a new one; null when full. */
  getOrCreate(id: string): { session: PipelineSession; created: boolean } | null;
  end(id: string): void;
  size(): number;
  closeAll(): void;
}

export function createSessionRegistry(deps: PipelineDeps, logger: Logger, options: SessionRegistryOptions = {}): SessionRegistry {
  const maxSessions = options.maxSessions ?? 100;
  const sessions = new Map<string, PipelineSession>();

  function sweep(): void {
    for (const [id, session] of sessions) {
      if (session.isExpired()) {
        session.close();
        sessions.delete(id);
        logger.info({ sessionId: id }, "session expired");
      }
    }
  }

  const timer = setInterval(sweep, options.sweepIntervalMs ?? 30_000);
  timer.unref();

  return {
    getOrCreate(id) {
      const existing = sessions.get(id);
      if (existing && !existing.isExpired()) return { session: existing, created: false };
      sweep();
      if (sessions.size >= maxSessions) return null;
      const session = createPipelineSession(id, deps, options.session);
      sessions.set(id, session);
      logger.info({ sessionId: id, active: sessions.size }, "session started");
      return { session, created: true };
    },

    end(id) {
      sessions.get(id)?.close();
      if (sessions.delete(id)) logger.info({ sessionId: id }, "session ended");
    },

    size: () => sessions.size,

    closeAll() {
      clearInterval(timer);
      for (const session of sessions.values()) session.close();
      sessions.clear();
    },
  };
}
