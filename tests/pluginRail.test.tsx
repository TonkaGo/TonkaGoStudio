import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { PluginRail, pluginRailItems } from "../src/studio/PluginRail";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "schema.tab": "Tab",
  },
}));

test("plugin rail is opt-in and prefers a registered native replacement", () => {
  const plugins = [
    { key: "shop", name: "Shop", version: "1", navigation: [
      { key: "shop", label: "Shop", icon: "category", route: "/admin/plugins/shop", sidebar: true },
      { key: "orders", label: "Bestellungen", route: "/admin/plugins/shop/orders" },
    ] },
    { key: "other", name: "Other", version: "1", navigation: [
      { key: "other", label: "Other", route: "/admin/plugins/other", sidebar: true },
    ] },
  ];
  const fallback = pluginRailItems(plugins, []);
  expect(fallback.map((item) => item.ref)).toEqual(["/admin/plugins/shop", "/admin/plugins/other"]);
  const items = pluginRailItems(plugins, [
    { key: "shop-native", label: "Shop", icon: "category", module: "shop-admin", sidebar: true, replacesPlugin: "shop" },
    { key: "hidden", label: "Hidden", module: "hidden" },
  ]);
  expect(items.map((item) => item.ref)).toEqual(["/admin/plugins/other", "shop-admin"]);

  const html = renderToStaticMarkup(<PluginRail items={items} activeTab={{
    key: "module:shop-admin", kind: "module", ref: "shop-admin", title: "Shop", dirty: false,
  }} onOpen={() => {}} />);
  expect(html).toContain('aria-label="Shop" title="Shop" aria-pressed="true"');
  expect(html).toContain('aria-label="Other" title="Other" aria-pressed="false"');
  expect(html).not.toContain("Bestellungen");
});

test("no opted-in plugins produce no rail", () => {
  expect(pluginRailItems([{ key: "x", name: "X", version: "1" }], [])).toEqual([]);
  expect(renderToStaticMarkup(<PluginRail items={[]} activeTab={undefined} onOpen={() => {}} />)).toBe("");
});
