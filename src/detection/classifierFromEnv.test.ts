// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parsePreference, selectClassifier } from "./classifierFromEnv";

describe("selectClassifier", () => {
  it("falls back to rules, and says so, when GEMINI_API_KEY is missing or empty", () => {
    for (const env of [{}, { GEMINI_API_KEY: "" }]) {
      const choice = selectClassifier(env, "auto");
      expect(choice).toMatchObject({ ok: true, value: { kind: "rules" } });
      if (choice.ok) expect(choice.value.description).toContain("GEMINI_API_KEY is not set");
    }
  });

  it("uses the LLM when a key is set, and announces that text leaves the machine", () => {
    const choice = selectClassifier({ GEMINI_API_KEY: "sk-test", DETECTION_MODEL: "gemini-test-model" }, "auto");
    expect(choice).toMatchObject({ ok: true, value: { kind: "llm" } });
    if (choice.ok) expect(choice.value.description).toMatch(/gemini-test-model.*sent to the Gemini API/);
  });

  it("honors a forced preference", () => {
    expect(selectClassifier({ GEMINI_API_KEY: "sk-test" }, "rules")).toMatchObject({ ok: true, value: { kind: "rules" } });
    expect(selectClassifier({}, "llm")).toMatchObject({ ok: false });
  });

  it("parses the preference string", () => {
    expect(parsePreference(undefined)).toBe("auto");
    expect(parsePreference("rules")).toBe("rules");
    expect(parsePreference("gpt")).toBeNull();
  });
});
