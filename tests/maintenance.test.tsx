import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MaintenanceCard } from "../src/studio/features/administration/MaintenanceCard";
import { changedRows, initialScope, type MaintenanceRow } from "../src/studio/features/administration/maintenanceStore";

const row = (site_id: number, change: Partial<MaintenanceRow> = {}): MaintenanceRow =>
  ({ site_id, name: `Site ${site_id}`, enabled: false, until: null, texts: {}, editable: true, ...change });

const languages = ["de", "en"].map((code) => ({ code, name: code, is_default: code === "de", active: true, fallbacks: [], is_mandatory: false }));

test("the card opens with a locked website the user may change", () => {
  expect(initialScope([row(0), row(1), row(2, { enabled: true })])).toBe(2);
  expect(initialScope([row(0, { enabled: true, editable: false }), row(1)])).toBe(1);
  expect(initialScope([])).toBe(0);
});

test("only changed websites are saved", () => {
  const saved = [row(0), row(1)];
  expect(changedRows(saved, saved)).toEqual([]);
  const next = row(1, { enabled: true });
  expect(changedRows(saved, [row(0), next])).toEqual([next]);
});

test("read-only websites stay out of the card", () => {
  expect(renderToStaticMarkup(<MaintenanceCard languages={languages} onChange={() => undefined} rows={[row(1, { editable: false })]} />)).toBe("");
});
