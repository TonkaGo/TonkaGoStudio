import { expect, test } from "bun:test";
import { emptyFilters, eventTone, logQuery } from "../src/studio/features/administration/eventLog";

test("combine filters and include the entire final local day", () => {
  const query = logQuery({ ...emptyFilters, user: " a+b ", site: "uk", bundle: "shop", name: "document.*",
    from: "2026-03-29", to: "2026-03-31" });
  expect(Object.fromEntries(new URLSearchParams(query!))).toEqual({
    user: "a+b", site: "uk", bundle: "shop", name: "document.*",
    from: new Date(2026, 2, 29).toISOString(), until: new Date(2026, 3, 1).toISOString(),
  });
});

test("reject reversed dates and clear all filters", () => {
  expect(logQuery({ ...emptyFilters, from: "2026-12-02", to: "2026-12-01" })).toBeNull();
  expect(logQuery(emptyFilters)).toBe("");
});

test("distinguish blocked and successful actions from neutral messages", () => {
  expect(eventTone("security.bundle_denied")).toBe("is-danger");
  expect(eventTone("security.login_failed")).toBe("is-danger");
  expect(eventTone("security.login")).toBe("is-success");
  expect(eventTone("security.recycle_restore")).toBe("is-success");
  expect(eventTone("security.recycle_purge_failed")).toBe("is-danger");
  expect(eventTone("vendor.custom")).toBe("is-info");
});
