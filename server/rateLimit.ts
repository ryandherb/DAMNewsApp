// Fixed-window counter: at most `limit` hits per key per `windowMs`. Bounded so a
// flood of distinct keys (IPs) can't grow memory without limit.

export interface RateLimiter {
  /** Counts a hit; false when the key is over its limit for this window. */
  allow(key: string): boolean;
}

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
  clock?: () => number;
}): RateLimiter {
  const { limit, windowMs } = options;
  const maxKeys = options.maxKeys ?? 10_000;
  const clock = options.clock ?? Date.now;
  const windows = new Map<string, { start: number; count: number }>();

  return {
    allow(key) {
      const now = clock();
      let entry = windows.get(key);
      if (!entry || now - entry.start >= windowMs) {
        if (!entry && windows.size >= maxKeys) {
          for (const [k, v] of windows) if (now - v.start >= windowMs) windows.delete(k);
          if (windows.size >= maxKeys) return false;
        }
        entry = { start: now, count: 0 };
        windows.set(key, entry);
      }
      entry.count += 1;
      return entry.count <= limit;
    },
  };
}
