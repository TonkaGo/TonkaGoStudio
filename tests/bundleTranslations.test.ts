import { expect, test } from "bun:test";
import { matchesStudioScope } from "../src/studio/features/translations/TranslationsTab";
import { t } from "../src/studio/i18n";
import { getStudioSdk } from "../src/studio/sdk/studioSdk";

test("bundle filters keep similar names and core labels separate", () => {
  expect(matchesStudioScope("bundle.shop.Title", "bundle.shop.")).toBe(true);
  expect(matchesStudioScope("bundle.shopping.Title", "bundle.shop.")).toBe(false);
  expect(matchesStudioScope("bundle.shop.Title", "ui")).toBe(false);
  expect(matchesStudioScope("login.submit", "ui")).toBe(true);
  expect(matchesStudioScope("bundle.shop.Title", "all")).toBe(true);
});

test("modules use the Studio translator", () => {
  expect(getStudioSdk().t).toBe(t);
});
