import { describe, expect, it } from "bun:test";

import { COUNTRY_CODES, countryFlag, countryName } from "../src/studio/ui/countries";
import { builtinKindOf } from "../src/studio/features/objects/fieldTypes";
import { buildObjectData } from "../src/studio/features/objects/objectData";

describe("countries data", () => {
  it("holds the full alpha-2 list including CH/DE/FR/IT/ES/US", () => {
    for (const code of ["CH", "DE", "FR", "IT", "ES", "US", "GB", "AT"]) {
      expect(COUNTRY_CODES).toContain(code);
    }
    expect(COUNTRY_CODES.length).toBeGreaterThanOrEqual(249);
  });

  it("builds regional-indicator flags", () => {
    expect(countryFlag("CH")).toBe("\u{1F1E8}\u{1F1ED}");
    expect(countryFlag("de")).toBe("\u{1F1E9}\u{1F1EA}");
    expect(countryFlag("X")).toBe("");
  });

  it("resolves localized names with English fallback", () => {
    // de: Schweiz; en: Switzerland. Intl data is runtime-provided,
    // so only assert known-good mappings loosely.
    expect(countryName("CH", "de")).toMatch(/Schweiz|Switzerland/);
    expect(countryName("CH", "en")).toMatch(/Switzerland/);
    expect(countryName("XX", "en")).toBe("XX");
  });
});

describe("country field wiring", () => {
  it("maps field types onto the picker widgets", () => {
    expect(builtinKindOf("country")).toBe("country");
    expect(builtinKindOf("countries")).toBe("countries");
  });

  it("serializes countries into a code array on save", () => {
    const definition = {
      fields: [
        { name: "home", type: "country" },
        { name: "ships_to", type: "countries" },
      ],
    };
    const result = buildObjectData(definition as never, { home: "CH", ships_to: '["DE","FR"]' }, {});
    expect(result).toEqual({ home: "CH", ships_to: ["DE", "FR"] });
  });
});
