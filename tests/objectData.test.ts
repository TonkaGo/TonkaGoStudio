import { expect, test } from "bun:test";

import type { ClassDefinition } from "../src/api/types";
import { buildObjectData } from "../src/studio/tabs/objectData";

test("keeps every localized value while building an object save payload", () => {
  const definition: ClassDefinition = {
    fields: [
      { name: "title", type: "input", localized: true },
      { name: "sku", type: "input" },
    ],
  };
  const localizedData = {
    title: { de: "Buch", en: "Book" },
  };

  expect(buildObjectData(definition, { sku: "BK-01" }, localizedData)).toEqual({
    title: { de: "Buch", en: "Book" },
    sku: "BK-01",
  });
});
