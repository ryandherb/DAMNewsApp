import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "./displaySettings";

describe("parseSettings", () => {
  it("falls back to defaults for missing or garbage input", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("nope")).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps good fields and repairs bad ones individually", () => {
    const parsed = parseSettings({
      transcriptFont: "lexend",
      boardFont: "comic-sans",
      uiScale: 9000,
      boardScale: Number.NaN,
      boardShare: 50,
    });
    expect(parsed.transcriptFont).toBe("lexend");
    expect(parsed.boardFont).toBe(DEFAULT_SETTINGS.boardFont);
    expect(parsed.uiScale).toBe(150);
    expect(parsed.boardScale).toBe(DEFAULT_SETTINGS.boardScale);
    expect(parsed.boardShare).toBe(50);
  });

  it("moves anyone who saved the old chalk handwriting face back to the default", () => {
    expect(parseSettings({ boardFont: "chalk" }).boardFont).toBe(DEFAULT_SETTINGS.boardFont);
  });
});
