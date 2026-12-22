import { afterEach, expect, test } from "bun:test";
import { shareEnd, shareEndValid, shareRange } from "../src/studio/shared/shareRange";
import { createShareLink, deleteShareLink, listShareLinks } from "../src/api/shareLinks";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("share links use the address of their element and send the CSRF token", async () => {
  const calls: { url: string; method: string; token: string | null; body: unknown }[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url), method: init?.method ?? "GET", token: new Headers(init?.headers).get("X-CSRF-Token"),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    if (init?.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json(init?.method === "POST" ? { id: 6, path: "/_tonkago/share/abc" } : { items: [{ id: 5 }] });
  }) as typeof fetch;

  expect((await listShareLinks("document", 3)).map((link) => link.id)).toEqual([5]);
  const created = await createShareLink("token", "asset", 9, { label: "Print", password: "", expires_at: "2026-12-29T22:59:59.000Z" });
  expect(created.path).toBe("/_tonkago/share/abc");
  await deleteShareLink("token", 6);

  expect(calls.map((call) => `${call.method} ${call.url.replace(/^.*(?=\/(documents|assets|share-links)\/)/, "")}`)).toEqual([
    "GET /documents/3/share-links", "POST /assets/9/share-links", "DELETE /share-links/6",
  ]);
  expect(calls.slice(1).map((call) => call.token)).toEqual(["token", "token"]);
  expect(calls[1]!.body).toEqual({ label: "Print", password: "", expires_at: "2026-12-29T22:59:59.000Z" });
});

test("a link ends at a chosen time within 90 days", () => {
  const now = new Date(2026, 11, 22, 23, 30);
  expect(shareRange(now)).toMatchObject({ min: "2026-12-22", suggested: "2026-12-29T23:59", max: "2027-03-22" });
  const end = new Date(shareEnd("2026-12-29T14:05"));
  expect([end.getDate(), end.getHours(), end.getMinutes()]).toEqual([29, 14, 5]);
  expect(["2026-12-22T23:31", "2027-03-22T23:59"].map((value) => shareEndValid(value, now))).toEqual([true, true]);
  expect(["", "2026-12-22T23:30", "2026-12-21T12:00", "2027-03-23T00:00"].map((value) => shareEndValid(value, now))).toEqual([false, false, false, false]);
});
