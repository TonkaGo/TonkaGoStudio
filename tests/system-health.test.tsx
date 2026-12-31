import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { InstalledVersions } from "../src/api/dashboard";
import { JobState, VersionList, versionsOf, type Job } from "../src/studio/workspace/SystemHealth";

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

const now = new Date("2026-12-31T12:00:00Z");
const jobs = (list: Job[] | undefined) => renderToStaticMarkup(<JobState jobs={list} now={now} />);

test("the jobs are fine while none failed and none is late", () => {
  const html = jobs([
    { name: "sessions", next_run: "2026-12-31T12:05:00Z", last: {} },
    { name: "search", next_run: "2026-12-31T11:59:59Z" },
    { name: "import", running: true, next_run: "2026-12-31T10:00:00Z" },
  ]);
  expect(html).toContain("is-success");
  expect(html).not.toContain("is-danger");
});

test("failed and overdue jobs are named", () => {
  const html = jobs([
    { name: "fine", next_run: "2026-12-31T12:05:00Z" },
    { name: "cleanup", next_run: "2026-12-31T12:05:00Z", last: { error: "Job failed." } },
    { name: "stopped", next_run: "0001-01-01T00:00:00Z" },
  ]);
  expect(html).toContain("· cleanup</span>");
  expect(html).toContain("· stopped</span>");
  expect(html).not.toContain("fine");
  expect(html).not.toContain("is-success");
});

test("an unreadable job list is an error, an empty one is not", () => {
  expect(jobs(undefined)).toContain("is-danger");
  expect(jobs([])).toBe("");
});
