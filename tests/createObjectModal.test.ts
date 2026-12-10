import { expect, test } from "bun:test";

import type { Class } from "../src/api/types";
import { initialObjectClass } from "../src/studio/tree/CreateObjectModal";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "common.kind": "Art",
  },
}));

const classes: Class[] = [
  { id: 8, name: "Artikel", definition: { fields: [] }, created_at: "", updated_at: "" },
  { id: 9, name: "Testklasse", definition: { fields: [] }, created_at: "", updated_at: "" },
];

test("the selected class is used instead of the first class", () => {
  expect(initialObjectClass(classes, 9)?.name).toBe("Testklasse");
  expect(initialObjectClass(classes)?.name).toBe("Artikel");
});

test("a missing selected class does not silently select a different class", () => {
  expect(initialObjectClass(classes, 10)).toBeNull();
});
