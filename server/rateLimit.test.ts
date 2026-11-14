// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rateLimit";

describe("createRateLimiter", () => {
  it("allows up to the limit per window, per key", () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, clock: () => now });
    expect([limiter.allow("a"), limiter.allow("a"), limiter.allow("a")]).toEqual([true, true, false]);
    expect(limiter.allow("b")).toBe(true);
    now = 1000;
    expect(limiter.allow("a")).toBe(true);
  });

  it("refuses new keys once full of live windows", () => {
    const limiter = createRateLimiter({ limit: 5, windowMs: 1000, maxKeys: 1, clock: () => 0 });
    expect(limiter.allow("a")).toBe(true);
    expect(limiter.allow("b")).toBe(false);
  });
});
