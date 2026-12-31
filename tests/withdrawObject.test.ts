import { afterEach, expect, test } from "bun:test";

import type { ObjectDetail } from "../src/api/types";
import { newerDraft, withdrawObject } from "../src/studio/features/objects/withdrawObject";

const detail = (kind: string, extra: object = {}) =>
  ({ object: { data: { title: "live" } }, versions: [{ number: 4, kind }], working_data: { title: "draft" }, ...extra }) as unknown as ObjectDetail;

const realFetch = globalThis.fetch;
const realWindow = (globalThis as { window?: unknown }).window;
afterEach(() => {
  globalThis.fetch = realFetch;
  (globalThis as { window?: unknown }).window = realWindow;
});

// serve answers the API and lists the calls that change something.
function serve(loaded: ObjectDetail) {
  const calls: { url: string; method: string; body: Record<string, unknown> }[] = [];
  (globalThis as { window?: unknown }).window = Object.assign(new EventTarget(), { location: { pathname: "/admin" } });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") calls.push({ url: String(url), method, body: JSON.parse(String(init?.body)) });
    return Response.json(method === "GET" ? loaded : { version: 5 });
  }) as typeof fetch;
  return calls;
}

test("only changes after the last publication are a draft", () => {
  expect(newerDraft(detail("publish"))).toBeNull();
  expect(newerDraft(detail("save"))).toEqual({ title: "draft" });
  expect(newerDraft(detail("save", { inheritance: { overrides: { title: "own" } } }))).toEqual({ title: "own" });
});

test("withdrawing a published object writes nothing else", async () => {
  const calls = serve(detail("publish"));
  await withdrawObject("token", 7);
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toEndWith("/objects/7/unpublish");
  expect(calls[0].body).toEqual({ base_version: 4 });
});

test("a newer draft stays the current state", async () => {
  const calls = serve(detail("save"));
  await withdrawObject("token", 7);
  expect(calls).toHaveLength(2);
  expect(calls[1].method).toBe("PUT");
  expect(calls[1].body).toMatchObject({ data: { title: "draft" }, base_version: 5 });
});
