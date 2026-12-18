import { describe, expect, test } from "bun:test";

import { pathForTab, tabFromPath } from "../src/studio/workspace/tabRoutes";
import type { TabKind } from "../src/studio/workspace/tabsStore";

// Every tab URL must parse back to the same kind: a miss falls through
// to the dashboard on reload or history navigation.
describe("tab URLs round-trip", () => {
  const tabs: { kind: TabKind; ref: number | string }[] = [
    { kind: "class-list", ref: 0 },
    { kind: "class", ref: 4 },
    { kind: "language-list", ref: 0 },
    { kind: "object", ref: 3 },
    { kind: "document", ref: 6 },
    { kind: "asset", ref: 21 },
    { kind: "asset-grid", ref: 0 },
    { kind: "object-grid", ref: 3 },
    { kind: "object-grid", ref: 0 },
    { kind: "language", ref: "de" },
    { kind: "users", ref: 0 },
    { kind: "roles", ref: 0 },
    { kind: "tags", ref: 0 },
    { kind: "predefined-properties", ref: 0 },
    { kind: "fieldcollections", ref: "" },
    { kind: "selectoptions", ref: "" },
    { kind: "quantityvalues", ref: 0 },
    { kind: "emails", ref: 0 },
    { kind: "notes", ref: 0 },
    { kind: "seo-robots", ref: 0 },
    { kind: "settings", ref: 0 },
    { kind: "cronjobs", ref: 0 },
    { kind: "translations", ref: 0 },
    { kind: "thumbnails", ref: 0 },
    { kind: "video-thumbnails", ref: 0 },
    { kind: "recyclebin", ref: 0 },
    { kind: "redirects", ref: 0 },
    { kind: "routes", ref: 0 },
    { kind: "website-settings", ref: 0 },
    { kind: "profile", ref: 0 },
  ];

  for (const tab of tabs) {
    test(`${tab.kind} ${tab.ref}`, () => {
      const parsed = tabFromPath(pathForTab(tab));
      expect(parsed?.kind).toBe(tab.kind);
    });
  }

  test("the asset grid is not the dashboard", () => {
    expect(tabFromPath("/admin/assets-grid")?.kind).toBe("asset-grid");
  });
});
