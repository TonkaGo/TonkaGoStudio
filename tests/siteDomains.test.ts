import { expect, test } from "bun:test";
import { siteDomainList } from "../src/studio/tree/SiteRootModal";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "settings.main_domain": "Hauptdomain",
    "tree.main_domain": "Hauptdomain",
  },
}));
// Additional German texts (dynamically built or fragment-matched expectations).
useI18nStore.setState((state) => ({
  messages: {
    ...state.messages,
    "tree.main_domain_required": "Bitte eine Hauptdomain für die zusätzlichen Domains eingeben.",
    "tree.domain_conflict": "Die Domain ist bereits zugeordnet oder die Site wurde zwischenzeitlich geändert. Bitte prüfen und erneut versuchen.",
  },
}));

test("keeps the main domain first and preserves additional domain order", () => {
  expect(siteDomainList(" example.com ", "www.example.com\n\n alias.example.com ")).toEqual([
    "example.com", "www.example.com", "alias.example.com",
  ]);
});

test("does not turn an additional domain into the main domain", () => {
  expect(siteDomainList("", "")).toEqual([]);
  expect(() => siteDomainList(" ", "www.example.com")).toThrow("Hauptdomain");
});
