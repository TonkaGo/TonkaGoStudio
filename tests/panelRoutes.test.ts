import { describe, expect, test } from "bun:test";

import { bundleOf, readPluginPage } from "../src/studio/workspace/pluginPage";
import { pathForTab, tabFromPath } from "../src/studio/workspace/tabRoutes";
import { useTabsStore } from "../src/studio/workspace/tabsStore";

describe("sections in the URL", () => {
  test("every section has an English address and comes back", () => {
    for (const [kind, panel, path] of [
      ["document", "versionen", "/admin/documents/3/versions"],
      ["object", "zeitplan", "/admin/objects/3/schedule"],
      ["asset", "bearbeiten", "/admin/assets/3/edit-image"],
    ] as const) {
      expect(pathForTab({ kind, ref: 3, panel })).toBe(path);
      expect(tabFromPath(path)).toMatchObject({ kind, ref: 3, panel });
    }
  });
  test("the first and an unknown section need no segment", () => {
    expect(pathForTab({ kind: "document", ref: 3, panel: "edit" })).toBe("/admin/documents/3");
    expect(tabFromPath("/admin/documents/3")?.panel).toBe("");
    expect(tabFromPath("/admin/documents/3/<script>")?.panel).toBe("");
    expect(pathForTab({ kind: "object", ref: 0, panel: "tags" })).toBe("/admin/objects/new");
    expect(pathForTab({ kind: "users", ref: 0, panel: "tags" })).toBe("/admin/users");
  });
});

describe("bundle pages", () => {
  const doc = (parts: Record<string, string>) => ({
    querySelector: (selector: string) => (parts[selector] === undefined ? null : { textContent: parts[selector] }),
  }) as unknown as Document;
  const label = ".document-subnav-item-active .document-subnav-label";

  test("name the tab", () => {
    expect(readPluginPage("/admin/plugins/shop/orders/", doc({ h1: " Shop ", [label]: "Orders" })))
      .toEqual({ route: "/admin/plugins/shop/orders", title: "Shop · Orders" });
    expect(readPluginPage("/admin/plugins/forms", doc({ h1: "Form builder", [label]: "Form builder" }))?.title).toBe("Form builder");
    expect(readPluginPage("/admin/plugins/x", doc({}))?.title).toBe("");
  });
  test("belong to their bundle", () => {
    expect(bundleOf("/admin/plugins/shop/orders?x=/a")).toBe("shop");
    expect(bundleOf("/admin/plugins/shop?tab=a")).toBe("shop");
  });
  test("other addresses are ignored", () => {
    expect(readPluginPage("/admin/documents/3", doc({ h1: "x" }))).toBeNull();
    expect(readPluginPage("/admin/plugins/%2e%2e/users", doc({ h1: "x" }))).toBeNull();
  });
});

test("a moved tab keeps its place and joins an open one", () => {
  const tab = (ref: string) => ({ key: `plugin:${ref}`, kind: "plugin" as const, ref, title: ref, dirty: false });
  useTabsStore.setState({ tabs: [tab("a"), tab("b"), tab("c")], activeKey: "plugin:a" });
  useTabsStore.getState().moveTo("plugin:a", "c", "C");
  const state = useTabsStore.getState();
  expect(state.tabs.map((entry) => entry.key)).toEqual(["plugin:c", "plugin:b"]);
  expect(state.tabs[0].title).toBe("C");
  expect(state.activeKey).toBe("plugin:c");
});
