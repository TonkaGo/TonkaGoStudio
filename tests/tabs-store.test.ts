import { describe, expect, test } from "bun:test";

import { moveTab, tabName, useTabsStore, type StudioTab } from "../src/studio/workspace/tabsStore";

const tab = (key: string): StudioTab => ({ key, kind: "settings", title: key, ref: 0, dirty: false });

describe("moveTab", () => {
  test("moves a tab right and left of the target", () => {
    const tabs = [tab("a"), tab("b"), tab("c"), tab("d")];
    expect(moveTab(tabs, "a", "c", false).map((entry) => entry.key)).toEqual(["b", "a", "c", "d"]);
    expect(moveTab(tabs, "a", "c", true).map((entry) => entry.key)).toEqual(["b", "c", "a", "d"]);
    expect(moveTab(tabs, "d", "b", false).map((entry) => entry.key)).toEqual(["a", "d", "b", "c"]);
    expect(moveTab(tabs, "d", "b", true).map((entry) => entry.key)).toEqual(["a", "b", "d", "c"]);
  });

  test("no-ops for same or unknown keys", () => {
    const tabs = [tab("a"), tab("b")];
    expect(moveTab(tabs, "a", "a", true)).toBe(tabs);
    expect(moveTab(tabs, "x", "b", true)).toBe(tabs);
    expect(moveTab(tabs, "a", "x", true)).toBe(tabs);
  });
});

describe("restoreTabs", () => {
  test("restores saved order, sanitizes unknown kinds and duplicates", () => {
    useTabsStore.setState({
      tabs: [{ key: "dashboard:0", kind: "dashboard", title: "Dashboard", ref: 0, dirty: false }],
      activeKey: "dashboard:0",
      hydrated: false,
    });
    useTabsStore.getState().restoreTabs([
      { kind: "bogus" as never, ref: 1, title: "Nope" },
      { kind: "document", ref: 3, title: "Doc" },
      { kind: "document", ref: 3, title: "Dup" },
      { kind: "settings", ref: 0, title: "Settings" },
    ], "document:3");
    const state = useTabsStore.getState();
    expect(state.tabs.map((entry) => entry.key)).toEqual(["dashboard:0", "document:3", "settings:0"]);
    expect(state.activeKey).toBe("document:3");
    expect(state.hydrated).toBe(true);
  });
});

test("reopening the dashboard preserves unsaved tabs and focuses a single dashboard", () => {
  const original = useTabsStore.getState();
  try {
    const draft = { ...tab("document:42"), kind: "document" as const, ref: 42, dirty: true };
    useTabsStore.setState({ tabs: [draft], activeKey: draft.key });
    const home = { kind: "dashboard" as const, ref: 0, title: "Dashboard" };
    original.openTab(home);
    original.openTab(home);
    const state = useTabsStore.getState();
    expect(state.activeKey).toBe("dashboard:0");
    expect(state.tabs.filter((item) => item.kind === "dashboard")).toHaveLength(1);
    expect(state.tabs.find((item) => item.key === draft.key)?.dirty).toBe(true);
  } finally {
    useTabsStore.setState(original);
  }
});

describe("tab names", () => {
  test("a loaded element shows its key, never only its ID", () => {
    const store = useTabsStore.getState();
    const title = () => useTabsStore.getState().tabs.find((tab) => tab.key === "asset:3")!;
    store.openTab({ kind: "asset", ref: 3, title: "Asset 3" });
    expect(tabName(title())).toBe("Asset 3");
    store.setTitle("asset:3", "/photos/sea.jpg");
    expect(tabName(title())).toBe("sea.jpg");
    // A link that knows only the ID must not take the name away.
    store.openTab({ kind: "asset", ref: 3, title: "ID 3" });
    expect(title().title).toBe("/photos/sea.jpg");
    // A new path replaces the old one.
    store.openTab({ kind: "asset", ref: 3, title: "/archive/sea.jpg" });
    expect(title().title).toBe("/archive/sea.jpg");
    store.forceClose("asset:3");
  });
  test("the start page and other tabs keep their title", () => {
    expect(tabName({ kind: "document", title: "/" })).toBe("/");
    expect(tabName({ kind: "class", title: "A/B" })).toBe("A/B");
  });
});
