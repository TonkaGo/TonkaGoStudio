import { describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";

import { LANGUAGE_PRESETS, languageFlagCode } from "../src/studio/ui/LanguagePicker";
import { languageRegionCode } from "../src/studio/ui/FlagIcon";
import { LANGUAGE_CODES, languageName } from "../src/studio/ui/languageCodes";

describe("languageFlagCode / languageRegionCode", () => {
  it("uses the region part as the flag crest code", () => {
    expect(languageFlagCode("de_CH")).toBe("CH");
    expect(languageFlagCode("en_GB")).toBe("GB");
    expect(languageFlagCode("de")).toBe("DE");
    expect(languageFlagCode("fr")).toBe("FR");
    // Bare "en" has no region/asset: show Great Britain (GB).
    expect(languageFlagCode("en")).toBe("GB");
    expect(languageFlagCode("en_US")).toBe("US");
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

describe("ISO language codes (creation picker)", () => {
  it("holds the full ISO 639-1 set", () => {
    expect(LANGUAGE_CODES.length).toBeGreaterThanOrEqual(120);
    for (const code of ["de", "en", "fr", "it", "es", "ja", "zh", "ru", "pt", "pl"]) {
      expect(LANGUAGE_CODES).toContain(code);
    }
    // Untouched regional variants stay in the presets only.
    expect(LANGUAGE_CODES).not.toContain("de_CH");
  });

  it("resolves native names via Intl.DisplayNames", () => {
    // Runtime-provided data: assert known-good mappings loosely.
    expect(languageName("de", "de")).toMatch(/Deutsch|German/);
    expect(languageName("fr", "en")).toMatch(/French/);
    expect(languageName("xx", "en")).toBe("xx");
  });

  it("gives every listed code a flag file and a full language name", () => {
    // Curated list: deprecated aliases and codes without a crest or
    // full name stay out (see languageCodes.ts).
    for (const removed of ["iw", "in", "ji", "jw", "mo", "sh", "tl", "eo", "aa", "iu", "no"]) {
      expect(LANGUAGE_CODES).not.toContain(removed);
    }
    // Bare codes map onto their country crest; "en" shows GB.
    for (const code of LANGUAGE_CODES) {
      const crest = languageFlagCode(code);
      expect(crest.length).toBeGreaterThanOrEqual(2);
      expect(crest).not.toBe("EN");
      expect(existsSync(new URL(`../public/flags/${crest.toLowerCase()}.svg`, import.meta.url))).toBe(true);
      expect(languageName(code, "en")).not.toBe(code);
    }
    expect(languageFlagCode("ja")).toBe("JP");
    expect(languageFlagCode("zh")).toBe("CN");
    expect(languageFlagCode("el")).toBe("GR");
    expect(languageFlagCode("uk")).toBe("UA");
    expect(languageFlagCode("ar")).toBe("SA");
  });
});
