import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { InstalledVersions } from "../src/api/dashboard";
import { VersionList, versionsOf } from "../src/studio/workspace/SystemHealth";

const render = (versions: InstalledVersions, notices: Record<string, string> = {}) =>
  renderToStaticMarkup(<VersionList versions={versions} notices={notices} />);

test("every part shows its version and whether it is current", () => {
  const html = render({
    checked: true,
    parts: [
      { part: "core", name: "TonkaGo Core", installed: "2026.12.4", status: "current" },
      { part: "studio", name: "TonkaGo Studio", installed: "2026.12.1", status: "update", version: "2026.12.2" },
      { part: "shop", name: "Shop <b>", installed: "2026.12.0", status: "security", version: "2026.12.1" },
      { part: "own", name: "", installed: "", status: "unknown" },
    ],
  }, { shop: "Needs a newer core" });
  expect(html).toContain("TonkaGo Core <strong>2026.12.4</strong>");
  expect(html.match(/is-success/g)).toHaveLength(1);
  expect(html).toContain(": 2026.12.2</span>");
  expect(html).toContain("Shop &lt;b&gt;");
  expect(html.match(/is-danger/g)).toHaveLength(1);
  expect(html).toContain("own <strong>—</strong>");
  expect(html).toContain('role="alert">Needs a newer core');
  expect(html).not.toContain("dashboard-stat-sub");
});

test("a server that does not look says so", () => {
  expect(render({ checked: false, parts: [] })).toContain("dashboard-stat-sub");
});

test("an older core names only the bundles", () => {
  expect(versionsOf(undefined, [{ key: "shop", name: "Shop", version: "2026.12.0" }]).parts)
    .toEqual([{ part: "shop", name: "Shop", installed: "2026.12.0", status: "unknown" }]);
});
