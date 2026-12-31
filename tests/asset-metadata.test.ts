import { expect, test } from "bun:test";
import { cleanAssetMetadata } from "../src/studio/features/assets/AssetMetadataPanel";

// A plain text from before the languages must not be split into letters.
test("saving keeps a text for every language", () => {
  const saved = cleanAssetMetadata({ alt: "Iceland", title: "Iceland" });
  expect(saved.alt).toEqual({ "": "Iceland" });
  expect(saved.title).toEqual({ "": "Iceland" });
  expect(cleanAssetMetadata({ alt: { "": "Iceland", de: "Island", en: " " } }).alt).toEqual({ "": "Iceland", de: "Island" });
  expect(cleanAssetMetadata({ alt: "" }).alt).toBeUndefined();
});
