import { expect, test } from "bun:test";
import { t, useI18nStore } from "../src/studio/i18n";

test("translate complete sentences with repeated and reordered dynamic values", () => {
  const before = useI18nStore.getState().messages;
  try {
    useI18nStore.setState({ messages: { order: "{count} items for {name}, order {number} ({name})" } });
    expect(t("order", { name: "Sam", number: "A42", count: 0 })).toBe("0 items for Sam, order A42 (Sam)");
    expect(t("{x} {y} {missing} {constructor} {{x}}", { x: "$1{y}", y: 2 }))
      .toBe("$1{y} 2 {missing} {constructor} {{x}}");
    expect(t("common.page_of", { page: 1, pages: 4 })).toBe("Page 1 of 4");
  } finally {
    useI18nStore.setState({ messages: before });
  }
});
