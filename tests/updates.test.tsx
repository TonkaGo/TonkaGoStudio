import { afterEach, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

import { UpdateButton, UpdatesPanel, useUpdatesStore } from "../src/studio/workspace/updates";

const update = { part: "shop", name: "Shop <b>", installed: "2026.12.0", version: "2026.12.1", security: false };
const render = () => renderToStaticMarkup(<MemoryRouter><UpdateButton isAdmin /><UpdatesPanel /></MemoryRouter>);

// The server rendering of zustand reads the initial state.
const initial = useUpdatesStore.getInitialState();
const show = (updates: typeof initial.updates) => { initial.updates = updates; };
afterEach(() => show([]));

test("without an update nothing is shown", () => {
  expect(render()).toBe("");
});

test("an update is shown in the bar and on the dashboard", () => {
  show([update]);
  const html = render();
  expect(html).toContain("is-info");
  expect(html).toContain("Shop &lt;b&gt; 2026.12.0 → <strong>2026.12.1</strong>");
  expect(html).not.toContain("is-danger");
});

test("a security update is marked", () => {
  show([update, { ...update, part: "core", security: true }]);
  const html = render();
  expect(html).toContain("dashboard-updates is-danger");
  expect(html).not.toContain("is-info");
  expect(html).toContain('<span class="studio-error-log-count">2</span>');
});
