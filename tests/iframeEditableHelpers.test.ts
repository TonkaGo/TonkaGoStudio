import { describe, expect, test } from "bun:test";

import {
  assetAltText,
  assetTitleText,
  isBuiltInEditableKind,
  parseInternalTarget,
} from "../src/studio/features/documents/iframeEditableHelpers";

describe("assetAltText", () => {
  test("prefers the requested language, then stays empty", () => {
    const metadata = { alt: { en: "Hello", de: "Hallo" } };
    expect(assetAltText(metadata, ["de"])).toBe("Hallo");
    expect(assetAltText(metadata, ["fr"])).toBe("");
  });

  test("without languages it falls back to the first sorted entry", () => {
    expect(assetAltText({ alt: { en: "Hello", de: "Hallo" } }, [])).toBe("Hallo");
    expect(assetAltText(undefined, ["de"])).toBe("");
    expect(assetAltText({ title: "Nur Titel" }, [])).toBe("");
  });

  test("a plain text is valid for every language", () => {
    expect(assetAltText({ alt: "Iceland" }, ["de"])).toBe("Iceland");
    expect(assetAltText({ alt: { "": "Iceland", de: "Island" } }, ["de"])).toBe("Island");
    expect(assetAltText({ alt: { "": "Iceland", de: "Island" } }, ["en"])).toBe("Iceland");
  });
});

describe("assetTitleText", () => {
  test("returns the string title or empty", () => {
    expect(assetTitleText({ title: "Titel" })).toBe("Titel");
    expect(assetTitleText(null)).toBe("");
    expect(assetTitleText(undefined)).toBe("");
    expect(assetTitleText({ title: { de: "Alpen", en: "Alps" } }, ["en", "de"])).toBe("Alps");
    expect(assetTitleText({ title: { de: "Alpen" } }, ["fr", "de"])).toBe("Alpen");
    expect(assetTitleText({ title: { "": "Berge", en: "" } }, ["en"])).toBe("Berge");
    expect(assetTitleText({ title: { de: "Alpen" } }, ["fr"])).toBe("");
    expect(assetTitleText({ title: { en: "Alps", de: "Alpen" } })).toBe("Alpen");
  });
});

describe("isBuiltInEditableKind", () => {
  test("core kinds are built in, custom types are not", () => {
    expect(isBuiltInEditableKind("core/video")).toBe(true);
    expect(isBuiltInEditableKind("image")).toBe(true);
    expect(isBuiltInEditableKind("custom/widget")).toBe(false);
  });
});

describe("parseInternalTarget", () => {
  test("extracts document and asset ids, rejects external targets", () => {
    expect(parseInternalTarget("document:42")).toEqual({ kind: "document", id: 42 });
    expect(parseInternalTarget("asset:7")).toEqual({ kind: "asset", id: 7 });
    expect(parseInternalTarget("/asset/7")).toEqual({ kind: "asset", id: 7 });
    expect(parseInternalTarget("/_tonkago/document/42")).toBeNull();
    expect(parseInternalTarget("https://example.test/asset/7")).toBeNull();
    expect(parseInternalTarget("/other/7")).toBeNull();
  });
});
