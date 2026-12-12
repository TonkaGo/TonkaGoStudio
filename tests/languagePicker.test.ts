import { describe, expect, it } from "bun:test";

import { LANGUAGE_PRESETS, languageFlag } from "../src/studio/ui/LanguagePicker";

describe("languageFlag", () => {
  it("uses the region part as the flag crest", () => {
    expect(languageFlag("de_CH")).toBe("\u{1F1E8}\u{1F1ED}");
    expect(languageFlag("en_GB")).toBe("\u{1F1EC}\u{1F1E7}");
    expect(languageFlag("de")).toBe("\u{1F1E9}\u{1F1EA}");
    expect(languageFlag("fr")).toBe("\u{1F1EB}\u{1F1F7}");
    expect(languageFlag("x")).toBe("");
    expect(languageFlag("")).toBe("");
  });
});

describe("language presets", () => {
  it("offers the creation presets with fixed codes", () => {
    expect(LANGUAGE_PRESETS.map((preset) => preset.code)).toContain("de_CH");
    expect(LANGUAGE_PRESETS.map((preset) => preset.code)).toContain("en");
    expect(LANGUAGE_PRESETS.length).toBeGreaterThanOrEqual(15);
  });
});
