import { describe, expect, it } from "vitest";
import { isLoopback } from "./devPlugin";

describe("isLoopback", () => {
  it("accepts only this machine", () => {
    expect(["127.0.0.1", "::1", "::ffff:127.0.0.1"].map(isLoopback)).toEqual([true, true, true]);
    expect(["10.0.0.5", "192.168.1.2", "::ffff:10.0.0.5", "", undefined].map(isLoopback)).toEqual([false, false, false, false, false]);
  });
});
