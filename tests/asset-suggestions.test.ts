import { expect, test } from "bun:test";
import { suggestionPatch, tagSuggestions, textSuggestions } from "../src/studio/features/assets/assetSuggestions";
import { useSdkStore } from "../src/studio/sdk/sdkStore";

const answer = {
  texts: {
    de: { alt: " Rotes Zelt ", title: "Zelt", description: 7 },
    en: { alt: "Red tent", other: "x" },
    xx: { alt: "unknown language" },
  },
  tags: [4, "5", 99, 6],
};

test("only known languages, fields and changed texts are offered", () => {
  const metadata = { alt: { de: "Altes Zelt" }, title: { de: "Zelt" } };
  expect(textSuggestions(answer, metadata, ["de", "en", "fr"])).toEqual([
    { key: "de:alt", language: "de", field: "alt", text: "Rotes Zelt", current: "Altes Zelt" },
    { key: "en:alt", language: "en", field: "alt", text: "Red tent", current: "" },
  ]);
  for (const bad of [null, "x", [], { texts: [] }, { texts: { de: null } }]) expect(textSuggestions(bad, {}, ["de"])).toEqual([]);
  expect(textSuggestions({ texts: {} }, {}, ["constructor"])).toEqual([]);
});

test("only existing tags that are not assigned are offered", () => {
  const tags = [{ id: 4 }, { id: 5 }, { id: 6 }];
  expect(tagSuggestions(answer, tags, [6])).toEqual([{ id: 4 }]);
  expect(tagSuggestions({}, tags, [])).toEqual([]);
});

test("chosen texts keep the other languages", () => {
  const metadata = { alt: { fr: "Tente" }, title: "Tent" };
  const chosen = textSuggestions(answer, metadata, ["de", "en"]);
  expect(suggestionPatch(metadata, chosen)).toEqual({
    alt: { fr: "Tente", de: "Rotes Zelt", en: "Red tent" },
    title: { "": "Tent", de: "Zelt" },
  });
  expect(suggestionPatch(metadata, [])).toEqual({});
});

test("a tool replaces the one with the same key and reset removes it", () => {
  const { registerAssetTextTool, reset } = useSdkStore.getState();
  const send = async () => ({});
  registerAssetTextTool({ key: "a", label: "One", send });
  registerAssetTextTool({ key: "a", label: "Two", send });
  registerAssetTextTool({ key: "", label: "Bad", send });
  expect(useSdkStore.getState().assetTextTools.map((tool) => tool.label)).toEqual(["Two"]);
  reset();
  expect(useSdkStore.getState().assetTextTools).toEqual([]);
});
