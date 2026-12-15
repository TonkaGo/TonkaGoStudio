import { describe, expect, test } from "bun:test";

import {
  collectionEntryString,
  flattenData,
  flattenLocalized,
  parseCollectionEntryValue,
  parseDateRangeValue,
  parseQuantityValue,
  sliderBoundsOf,
  translateLayoutText,
} from "../src/studio/features/objects/objectFieldValues";
import type { ClassDefinition } from "../src/studio/api/types";

const definition = {
  fields: [
    { name: "title", type: "input" },
    { name: "body", type: "input", localized: true },
    { name: "tags", type: "multiselect" },
    { name: "rel", type: "relation" },
  ],
} as unknown as ClassDefinition;

describe("flattenData", () => {
  test("skips localized fields and JSON-encodes structured values", () => {
    const flat = flattenData(definition, {
      title: "T",
      body: { de: "B" },
      tags: ["a"],
      rel: { type: "object", id: 3 },
    });
    expect(flat.title).toBe("T");
    expect(flat.body).toBeUndefined();
    expect(flat.tags).toBe(JSON.stringify(["a"]));
    expect(flat.rel).toBe(JSON.stringify({ type: "object", id: 3 }));
  });

  test("null definition yields an empty map", () => {
    expect(flattenData(null, {})).toEqual({});
  });
});

describe("flattenLocalized", () => {
  test("extracts per-language raw inputs only for localized fields", () => {
    const localized = flattenLocalized(definition, { title: "T", body: { de: "Hallo", en: "Hello" } });
    expect(localized.body).toEqual({ de: "Hallo", en: "Hello" });
    expect(localized.title).toBeUndefined();
  });
});

describe("parseCollectionEntryValue", () => {
  test("coerces checkbox, number and multiselect entries", () => {
    expect(parseCollectionEntryValue("checkbox", "on")).toBe(true);
    expect(parseCollectionEntryValue("checkbox", "off")).toBe(false);
    expect(parseCollectionEntryValue("number", "2.5")).toBe(2.5);
    expect(parseCollectionEntryValue("multiselect", '["a","b"]')).toEqual(["a", "b"]);
    expect(parseCollectionEntryValue("languages", "")).toBeUndefined();
  });

  test("collectionEntryString mirrors the structured types", () => {
    expect(collectionEntryString(["a"], "multiselect")).toBe(JSON.stringify(["a"]));
    expect(collectionEntryString(7, "number")).toBe("7");
    expect(collectionEntryString(undefined, "input")).toBe("");
  });
});

describe("translateLayoutText", () => {
  test("prefers the translation, then the fallback", () => {
    expect(translateLayoutText("k", "Fallback", { k: "Übersetzt" })).toBe("Übersetzt");
    expect(translateLayoutText("k", "Fallback", {})).toBe("Fallback");
    expect(translateLayoutText("k", undefined, {}, true)).toBe("k");
  });
});

describe("sliderBoundsOf and structured parsers", () => {
  test("slider bounds fall back to 0/100/1", () => {
    expect(sliderBoundsOf({ options: [] } as never)).toEqual([0, 100, 1]);
    expect(sliderBoundsOf({ options: ["5", "50", "0"] } as never)).toEqual([5, 50, 1]);
  });

  test("date range and quantity tolerate legacy plain text", () => {
    expect(parseDateRangeValue(JSON.stringify({ from: "2026-01-01", to: "2026-01-02" }))).toEqual({ from: "2026-01-01", to: "2026-01-02" });
    expect(parseDateRangeValue("garbage")).toEqual({ from: "", to: "" });
    expect(parseQuantityValue(JSON.stringify({ value: 3, unit: "kg" }))).toEqual({ value: "3", unit: "kg" });
    expect(parseQuantityValue("")).toEqual({ value: "", unit: "" });
  });
});
