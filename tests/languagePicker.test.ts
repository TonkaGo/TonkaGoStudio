import { describe, expect, it } from "bun:test";

import { LANGUAGE_PRESETS, languageFlagCode } from "../src/studio/ui/LanguagePicker";
import { languageRegionCode } from "../src/studio/ui/FlagIcon";

describe("languageFlagCode / languageRegionCode", () => {
  it("uses the region part as the flag crest code", () => {
    expect(languageFlagCode("de_CH")).toBe("CH");
    expect(languageFlagCode("en_GB")).toBe("GB");
    expect(languageFlagCode("de")).toBe("DE");
    expect(languageFlagCode("fr")).toBe("FR");
    expect(languageFlagCode("x")).toBe("X");
    expect(languageFlagCode("")).toBe("");
    expect(languageRegionCode("de_CH")).toBe("CH");
  });
});

describe("language presets", () => {
  it("offers the creation presets with fixed codes", () => {
    expect(LANGUAGE_PRESETS.map((preset) => preset.code)).toContain("de_CH");
    expect(LANGUAGE_PRESETS.map((preset) => preset.code)).toContain("en");
    expect(LANGUAGE_PRESETS.length).toBeGreaterThanOrEqual(15);
  });
});
