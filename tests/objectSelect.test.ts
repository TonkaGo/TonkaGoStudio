import { afterEach, expect, test } from "bun:test";
import { objectTitle, objectsOfClasses } from "../src/studio/ui/ObjectSelect";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function serve(total: number) {
  const calls: URL[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    calls.push(url);
    const page = Number(url.searchParams.get("page")), perPage = Number(url.searchParams.get("per_page"));
    const items = Array.from({ length: Math.max(0, Math.min(perPage, total - (page - 1) * perPage)) }, (_, i) => ({ id: (page - 1) * perPage + i + 1 }));
    return Response.json({ items, page, per_page: perPage, total, pages: Math.max(1, Math.ceil(total / perPage)) });
  }) as typeof fetch;
  return calls;
}

test("names an object by title, name or key", () => {
  expect(objectTitle({ key: "tour", data: { title: " Tour feedback " } })).toBe("Tour feedback");
  expect(objectTitle({ key: "tent", data: { title: "", name: "Tent" } })).toBe("Tent");
  expect(objectTitle({ key: "tent", data: { title: { en: "Tent" } } })).toBe("tent");
});

test("loads every page of the class", async () => {
  const calls = serve(230);
  expect((await objectsOfClasses(["form_definition"]))?.length).toBe(230);
  expect(calls.length).toBe(3);
  expect(calls[0].searchParams.get("class")).toBe("form_definition");
});

test("leaves long lists to the element picker", async () => {
  const calls = serve(5000);
  expect(await objectsOfClasses(["product"])).toBeNull();
  expect(calls.length).toBe(1);
});

test("handles a class without objects", async () => {
  serve(0);
  expect(await objectsOfClasses(["empty"])).toEqual([]);
});
