import { expect, test } from "bun:test";
import { groupTranslations } from "../src/studio/features/translations/TranslationsTab";

test("groups translations by key without losing language variants", () => {
  const grouped = groupTranslations([
    { key: "welcome", language: "en", text: "Welcome" },
    { key: "other", language: "de", text: "Andere" },
    { key: "welcome", language: "de", text: "Willkommen" },
  ]);
  expect([...grouped.keys()]).toEqual(["welcome", "other"]);
  expect(grouped.get("welcome")?.get("en")).toBe("Welcome");
  expect(grouped.get("welcome")?.get("de")).toBe("Willkommen");
  expect(grouped.get("other")?.get("en")).toBeUndefined();
});
