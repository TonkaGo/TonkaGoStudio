import { expect, test } from "bun:test";
import { groupTranslations, studioLanguages } from "../src/studio/features/translations/TranslationsTab";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "documents.email_to": "An",
    "objects.gender_other": "Andere",
    "schema.tab": "Tab",
  },
}));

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

test("studio languages include existing custom translations independently of site languages", () => {
  const languages = studioLanguages([{ key: "welcome", language: "pt", text: "Bem-vindo" }]);
  expect(languages.find((language) => language.code === "pt")?.name).toBe("pt");
  expect(languages.find((language) => language.code === "en")?.is_default).toBe(true);
  expect(languages.map((language) => language.code)).toContain("fr");
});
