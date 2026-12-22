import { afterEach, expect, test } from "bun:test";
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
  const created = await createShareLink("token", "asset", 9, { label: "Print", password: "", days: 7 });
  expect(created.path).toBe("/_tonkago/share/abc");
  await deleteShareLink("token", 6);

  expect(calls.map((call) => `${call.method} ${call.url.replace(/^.*(?=\/(documents|assets|share-links)\/)/, "")}`)).toEqual([
    "GET /documents/3/share-links", "POST /assets/9/share-links", "DELETE /share-links/6",
  ]);
  expect(calls.slice(1).map((call) => call.token)).toEqual(["token", "token"]);
  expect(calls[1]!.body).toEqual({ label: "Print", password: "", days: 7 });
});
