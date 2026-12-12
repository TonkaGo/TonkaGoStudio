import { describe, expect, it } from "bun:test";

import { builtinKindOf } from "../src/studio/features/objects/fieldTypes";
import { buildObjectData } from "../src/studio/features/objects/objectData";
import { parseDateRangeValue, parseQuantityValue, sliderBoundsOf } from "../src/studio/features/objects/ObjectTab";

describe("ReferenceCMS field type widgets", () => {
  it("maps the new types onto their widget kinds", () => {
    expect(builtinKindOf("password")).toBe("password");
    expect(builtinKindOf("slider")).toBe("slider");
    expect(builtinKindOf("color")).toBe("color");
    expect(builtinKindOf("link")).toBe("link");
    expect(builtinKindOf("language")).toBe("language");
    expect(builtinKindOf("languages")).toBe("languages");
    expect(builtinKindOf("daterange")).toBe("daterange");
    expect(builtinKindOf("quantityvalue")).toBe("quantityvalue");
  });

  it("serializes slider, daterange, quantityvalue and languages on save", () => {
    const definition = {
      fields: [
        { name: "level", type: "slider" },
        { name: "period", type: "daterange" },
        { name: "weight", type: "quantityvalue" },
        { name: "langs", type: "languages" },
      ],
    };
    const result = buildObjectData(definition as never, {
      level: "42",
      period: '{"from":"2026-01-01","to":"2026-01-31"}',
      weight: '{"value":2.5,"unit":"kg"}',
      langs: '["de","fr"]',
    }, {});
    expect(result).toEqual({
      level: 42,
      period: { from: "2026-01-01", to: "2026-01-31" },
      weight: { value: 2.5, unit: "kg" },
      langs: ["de", "fr"],
    });
  });

  it("reads slider bounds from options with defaults", () => {
    expect(sliderBoundsOf({ name: "x", type: "slider", options: ["5", "50", "2"] } as never)).toEqual([5, 50, 2]);
    expect(sliderBoundsOf({ name: "x", type: "slider" } as never)).toEqual([0, 100, 1]);
    expect(sliderBoundsOf({ name: "x", type: "slider", options: ["a"] } as never)).toEqual([0, 100, 1]);
  });

  it("parses daterange and quantity values defensively", () => {
    expect(parseDateRangeValue('{"from":"2026-01-01","to":"2026-01-31"}')).toEqual({ from: "2026-01-01", to: "2026-01-31" });
    expect(parseDateRangeValue("")).toEqual({ from: "", to: "" });
    expect(parseDateRangeValue("not json")).toEqual({ from: "", to: "" });
    expect(parseQuantityValue('{"value":2.5,"unit":"kg"}')).toEqual({ value: "2.5", unit: "kg" });
    expect(parseQuantityValue("")).toEqual({ value: "", unit: "" });
    expect(parseQuantityValue('{"value":null,"unit":"g"}')).toEqual({ value: "", unit: "g" });
  });
});

describe("collection entry serialization", () => {
  it("round-trips the structured new types as JSON strings", () => {
    const { collectionEntryString, parseCollectionEntryValue } = require("../src/studio/features/objects/ObjectTab");
    expect(collectionEntryString(["de", "fr"], "languages")).toBe('["de","fr"]');
    expect(parseCollectionEntryValue("languages", '["de","fr"]')).toEqual(["de", "fr"]);
    expect(collectionEntryString({ from: "2026-01-01", to: "2026-01-31" }, "daterange")).toBe('{"from":"2026-01-01","to":"2026-01-31"}');
    expect(parseCollectionEntryValue("daterange", '{"from":"2026-01-01","to":"2026-01-31"}'))
      .toEqual({ from: "2026-01-01", to: "2026-01-31" });
    expect(parseCollectionEntryValue("quantityvalue", '{"value":2.5,"unit":"kg"}')).toEqual({ value: 2.5, unit: "kg" });
    expect(parseCollectionEntryValue("quantityvalue", "")).toBeUndefined();
  });

  it("keeps scalar types scalar inside collections", () => {
    const { collectionEntryString, parseCollectionEntryValue } = require("../src/studio/features/objects/ObjectTab");
    expect(collectionEntryString("secret", "password")).toBe("secret");
    expect(parseCollectionEntryValue("password", "secret")).toBe("secret");
    expect(collectionEntryString(42, "slider")).toBe("42");
    expect(parseCollectionEntryValue("slider", "42")).toBe(42);
    expect(parseCollectionEntryValue("checkbox", "true")).toBe(true);
    expect(collectionEntryString(undefined, "input")).toBe("");
    expect(collectionEntryString(null, "input")).toBe("");
  });
});
