// Studio SDK: registries validate inputs, the loader resets and runs
// module init functions, and module tabs round-trip through the URL.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { useSdkStore } from "../src/studio/sdk/sdkStore";
import { loadStudioModules, getStudioSdk } from "../src/studio/sdk/studioSdk";
import { pathForTab, tabFromPath } from "../src/studio/workspace/tabRoutes";
import { pluginNavigationLinks } from "../src/studio/AdminNavigationMenu";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "common.type": "Typ",
    "documents.navigation": "Navigation",
    "schema.tab": "Tab",
    "thumbnails.media_new": "Neu",
    "translations.add_button": "Neu",
  },
}));

describe("studio sdk", () => {
  test("registries reject empty or malformed registrations", () => {
    const store = useSdkStore.getState();
    store.registerTab({ kind: "", title: "x", render: () => null });
    store.registerTab({ kind: "t1", title: "", render: () => null });
    store.registerTab({ kind: "t1", title: "Tab", render: () => null });
    store.registerContextMenu({ kind: "planet" as "object", label: "x", action: () => {} });
    store.registerContextMenu({ kind: "object", label: "", action: () => {} });
    store.registerFieldWidget("", () => null);
    expect(Object.keys(useSdkStore.getState().tabs)).toEqual(["t1"]);
    expect(useSdkStore.getState().menus).toHaveLength(0);
    expect(useSdkStore.getState().widgets).toEqual({});

    store.reset();
    expect(useSdkStore.getState().tabs).toEqual({});
  });

  test("loader resets registries and runs module init functions", async () => {
    const store = useSdkStore.getState();
    store.registerTab({ kind: "stale", title: "Alt", render: () => null });

    const loaded = await loadStudioModules(
      () =>
        Promise.resolve([
          { key: "one", studio_module: "/studio-module.js" },
          { key: "two", studio_module: "" },
          { key: "broken", studio_module: "/missing.js" },
        ]),
      (url) => {
        if (url.endsWith("/missing.js")) {
          return Promise.reject(new Error("404"));
        }
        return Promise.resolve({
          init: (sdk) => {
            sdk.registerTab({ kind: "fresh", title: "Neu", render: () => null });
            sdk.registerNav({ key: "n1", label: "Neu", module: "fresh" });
            sdk.registerContextMenu({ kind: "object", label: "Info", action: () => {} });
            sdk.registerFieldWidget("demo_color", () => null);
          },
        });
      },
    );
    expect(loaded).toEqual(["one"]);
    expect(Object.keys(useSdkStore.getState().tabs)).toEqual(["fresh"]);
    expect(useSdkStore.getState().nav).toHaveLength(1);
    expect(useSdkStore.getState().menus).toHaveLength(1);
    expect(Object.keys(useSdkStore.getState().widgets)).toEqual(["demo_color"]);
    store.reset();
  });

  test("sdk session and toast services work without modules", () => {
    const sdk = getStudioSdk();
    expect(sdk.version).toBe(1);
    expect(sdk.session()).toBeNull();
    expect(typeof sdk.h).toBe("function");
    expect(sdk.openTab).toBeInstanceOf(Function);
  });

  test("native modules render their own sections with the shared Studio tabs", () => {
    const sdk = getStudioSdk();
    const items = [
      { key: "products", label: "Produkte" },
      { key: "orders", label: "Bestellungen" },
    ];
    function ShopPage() {
      const [active, setActive] = sdk.useState("orders");
      return sdk.h(sdk.Fragment, null,
        sdk.h(sdk.SectionSubnav, {
          items,
          activeKey: active,
          onSelect: setActive,
          ariaLabel: "Shop",
          controlsId: "shop-panel",
          showLabels: "all",
        }),
        sdk.h("div", { id: "shop-panel", role: "tabpanel" }, active),
      );
    }

    sdk.registerTab({ kind: "shop-test", title: "Shop", render: () => sdk.h(ShopPage) });
    const spec = useSdkStore.getState().tabs["shop-test"];
    const html = renderToStaticMarkup(spec.render(sdk, "shop-test") as ReturnType<typeof sdk.h>);
    expect(html).toContain('role="tablist" aria-label="Shop"');
    expect(html).toContain('aria-selected="false" aria-controls="shop-panel" aria-label="Produkte"');
    expect(html).toContain('aria-selected="true" aria-controls="shop-panel" aria-label="Bestellungen"');
    expect(html).toContain('id="shop-panel" role="tabpanel">orders</div>');
    useSdkStore.getState().reset();
  });

  test("native navigation replaces only its plugin while preserving iframe fallback", () => {
    const plugins = [
      { key: "shop", name: "Shop", version: "1", navigation: [
        { key: "products", label: "Produkte", route: "/admin/plugins/shop/products" },
      ] },
      { key: "other", name: "Other", version: "1" },
    ];
    expect(pluginNavigationLinks(plugins, []).map((link) => link.route))
      .toEqual(["/admin/plugins/shop/products", "/admin/plugins/other"]);
    expect(pluginNavigationLinks(plugins, [
      { key: "shop-admin", label: "Shop", module: "shop-admin", replacesPlugin: "shop" },
    ]).map((link) => link.route)).toEqual(["/admin/plugins/other"]);
  });

  test("module tabs round-trip through their URL", () => {
    const store = useSdkStore.getState();
    store.registerTab({ kind: "demo-native", title: "Demo (native)", render: () => null });
    const path = pathForTab({ kind: "module", ref: "demo-native" });
    expect(path).toBe("/admin/module/demo-native");
    const target = tabFromPath(path);
    expect(target).toEqual({ kind: "module", ref: "demo-native", title: "Demo (native)" });
    const fallback = tabFromPath("/admin/module/unknown");
    expect(fallback).toEqual({ kind: "module", ref: "unknown", title: "unknown" });
    store.reset();
  });
});
