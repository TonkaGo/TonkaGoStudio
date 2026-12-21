import { discardDocumentDraft } from "../src/api/documents";
import { expect, test } from "bun:test";
import { createAutosaveQueue } from "../src/studio/features/documents/autosaveQueue";
import { discardTabChanges, registerDiscard } from "../src/studio/workspace/discardTabChanges";

test("discard waits for draft writes and skips late autosaves", async () => {
  const calls: string[] = [];
  const queue = createAutosaveQueue<string>(async (text) => { calls.push(text); }, () => {}, () => {});
  const clear = registerDiscard("document:1", () => queue.run(async () => {
    calls.push("discard");
    queue.submit("late");
    queue.dispose();
  }));
  queue.submit("write");
  await discardTabChanges("document:1");
  clear();
  expect(calls).toEqual(["write", "discard"]);
});

test("discard failure reaches the caller and stale cleanup cannot remove a newer editor", async () => {
  const old = registerDiscard("document:2", async () => {});
  const clear = registerDiscard("document:2", async () => { throw new Error("denied"); });
  old();
  await expect(discardTabChanges("document:2")).rejects.toThrow("denied");
  clear();
});

test("discard accepts a missing draft but surfaces permission errors", async () => {
  const original = globalThis.fetch;
  try {
    const reply = (status: number) => (async () => Response.json({
      error: { code: status === 404 ? "not_found" : "forbidden", message: "denied" },
    }, { status })) as typeof fetch;
    globalThis.fetch = reply(404);
    await discardDocumentDraft("csrf", 4);
    globalThis.fetch = reply(403);
    await expect(discardDocumentDraft("csrf", 4)).rejects.toThrow("denied");
  } finally {
    globalThis.fetch = original;
  }
});
