import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { PluginRail, pluginRailItems } from "../src/studio/PluginRail";
import { useRailPins } from "../src/studio/railPins";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "schema.tab": "Tab",
  },
}));

test("every plugin entry is pinnable and a native replacement wins", () => {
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
  // All navigation entries are pinnable now (no sidebar-flag gate);
  // pin keys are the `plugin:<key>:<itemKey>` form the admin menu writes.
  expect(fallback.map((item) => item.key)).toEqual(["plugin:shop:shop", "plugin:shop:orders", "plugin:other:other"]);
  const items = pluginRailItems(plugins, [
    { key: "shop-native", label: "Shop", icon: "category", module: "shop-admin", sidebar: true, replacesPlugin: "shop" },
    { key: "hidden", label: "Hidden", module: "hidden" },
  ]);
  expect(items.map((item) => item.key)).toEqual(["plugin:other:other", "module:shop-admin", "module:hidden"]);

  // The rail renders only pinned entries, in the stored order
  // (the same ordering the component applies to its items).
  useRailPins.setState({ pinned: ["module:shop-admin", "plugin:other:other"], loadedFor: 1 });
  const byKey = new Map(items.map((item) => [item.key, item]));
  const ordered = useRailPins.getState().pinned
    .map((key) => byKey.get(key))
    .filter((item) => item !== undefined);
  expect(ordered.map((item) => item?.label)).toEqual(["Shop", "Other"]);
  expect(ordered.map((item) => item?.ref)).toEqual(["shop-admin", "/admin/plugins/other"]);
  expect(ordered.some((item) => item?.label === "Bestellungen")).toBe(false);
  useRailPins.setState({ pinned: [], loadedFor: null });
});

test("a plugin without navigation falls back to one pinnable entry", () => {
  expect(pluginRailItems([{ key: "x", name: "X", version: "1" }], [])).toEqual([
    { key: "plugin:x", label: "X", icon: "extension", kind: "plugin", ref: "/admin/plugins/x" },
  ]);
  expect(renderToStaticMarkup(<PluginRail items={[]} activeTab={undefined} onOpen={() => {}} />)).toBe("");
});
