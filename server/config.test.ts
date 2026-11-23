// @vitest-environment node
import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

describe("GENERATION_TIMEOUT_MS", () => {
  it("is optional, and empty means unset", () => {
    for (const env of [{}, { GENERATION_TIMEOUT_MS: "" }]) {
      const config = loadConfig(env);
      expect(config.ok && config.value.GENERATION_TIMEOUT_MS).toBeUndefined();
    }
  });

  it("parses a whole number of milliseconds", () => {
    const config = loadConfig({ GENERATION_TIMEOUT_MS: "15000" });
    expect(config).toMatchObject({ ok: true, value: { GENERATION_TIMEOUT_MS: 15000 } });
  });

  it.each(["999", "60001", "ten", "1.5"])("rejects %s", (value) => {
    expect(loadConfig({ GENERATION_TIMEOUT_MS: value }).ok).toBe(false);
  });
});
