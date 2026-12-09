// Studio SDK: registries validate inputs, the loader resets and runs
// module init functions, and module tabs round-trip through the URL.
import { describe, expect, test } from "bun:test";

import { useSdkStore } from "../src/studio/sdk/sdkStore";
import { loadStudioModules, getStudioSdk } from "../src/studio/sdk/studioSdk";
import { pathForTab, tabFromPath } from "../src/studio/workspace/tabRoutes";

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
