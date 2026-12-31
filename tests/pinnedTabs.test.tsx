import { beforeEach, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { TabStrip } from "../src/studio/ui/TabStrip";
import { MAX_PINNED_TABS, useTabsStore, type StudioTab } from "../src/studio/workspace/tabsStore";

const tab = (ref: string): StudioTab => ({ key: `plugin:${ref}`, kind: "plugin", ref, title: ref, dirty: false });
const keys = () => useTabsStore.getState().tabs.map((entry) => entry.key);
const pinnedKeys = () => useTabsStore.getState().tabs.filter((entry) => entry.pinned).map((entry) => entry.key);

beforeEach(() => {
  useTabsStore.setState({ tabs: ["a", "b", "c", "d", "e", "f"].map(tab), activeKey: "plugin:a", persistEnabled: false });
});

test("pinned tabs move to the front and return behind the others' pins", () => {
  const { setPinned } = useTabsStore.getState();
  setPinned("plugin:c", true);
  expect(keys()).toEqual(["plugin:c", "plugin:a", "plugin:b", "plugin:d", "plugin:e", "plugin:f"]);
  setPinned("plugin:d", true);
  expect(pinnedKeys()).toEqual(["plugin:c", "plugin:d"]);
  setPinned("plugin:c", false);
  expect(keys()[0]).toBe("plugin:d");
});

test("only a few tabs can be pinned", () => {
  const { setPinned } = useTabsStore.getState();
  keys().forEach((key) => setPinned(key, true));
  expect(pinnedKeys()).toHaveLength(MAX_PINNED_TABS);
});

test("dragging cannot move a tab in front of the pinned ones", () => {
  const { setPinned, reorderTab } = useTabsStore.getState();
  setPinned("plugin:a", true);
  reorderTab("plugin:d", "plugin:a", false);
  expect(keys()).toEqual(["plugin:a", "plugin:d", "plugin:b", "plugin:c", "plugin:e", "plugin:f"]);
});

test("a closed tab opens again without its pin", () => {
  const { setPinned, forceClose, openTab } = useTabsStore.getState();
  setPinned("plugin:b", true);
  forceClose("plugin:b");
  openTab({ kind: "plugin", ref: "b", title: "b" });
  expect(pinnedKeys()).toEqual([]);
});

test("restoring keeps the pins in front and within the limit", () => {
  const stored = ["a", "b", "c", "d", "e", "f"].map((ref) => ({ kind: "plugin" as const, ref, title: ref, pinned: ref !== "a" }));
  useTabsStore.getState().restoreTabs(stored, null);
  expect(pinnedKeys()).toEqual(["plugin:b", "plugin:c", "plugin:d", "plugin:e"]);
  expect(keys().slice(0, MAX_PINNED_TABS)).toEqual(pinnedKeys());
});

test("a pinned tab shows its pin instead of the close button", () => {
  const html = renderToStaticMarkup(
    <TabStrip tabs={[{ key: "a", label: "Alpha", pinned: true }]} onActivate={() => undefined} onClose={() => undefined} onUnpin={() => undefined} />,
  );
  expect(html).toContain("tabstrip-pinned");
  expect(html.split("<button").length - 1).toBe(1);
});

test("a tab without its visible name keeps it for the tooltip and screen readers", () => {
  const html = renderToStaticMarkup(
    <TabStrip tabs={[{ key: "a", label: "Alpha", pinned: true, iconOnly: true }]} onActivate={() => undefined} onUnpin={() => undefined} />,
  );
  expect(html).not.toContain("tab-title");
  expect(html).toContain('aria-label="Alpha"');
  expect(html).toContain('title="Alpha"');
});
