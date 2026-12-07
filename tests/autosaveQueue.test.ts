import { expect, test } from "bun:test";
import { createAutosaveQueue } from "../src/studio/tabs/autosaveQueue";

test("saves the newest pending edit after the active save", async () => {
  const calls: number[] = [];
  const saved: number[] = [];
  let release = () => {};
  const first = new Promise<void>((resolve) => { release = resolve; });
  let finish = () => {};
  const finished = new Promise<void>((resolve) => { finish = resolve; });
  const queue = createAutosaveQueue(async (value: number) => {
    calls.push(value);
    if (value === 1) await first;
  }, (value) => {
    saved.push(value);
    if (value === 3) finish();
  }, (error) => { throw error; });
  queue.submit(1);
  queue.submit(2);
  queue.submit(3);
  expect(calls).toEqual([1]);
  release();
  await finished;
  expect(calls).toEqual([1, 3]);
  expect(saved).toEqual([1, 3]);
});

test("reports a failed save and still saves a newer pending edit", async () => {
  let reject = (_error: Error) => {};
  const first = new Promise<void>((_resolve, fail) => { reject = fail; });
  const errors: unknown[] = [];
  const saved: number[] = [];
  let finish = () => {};
  const finished = new Promise<void>((resolve) => { finish = resolve; });
  const queue = createAutosaveQueue(async (value: number) => {
    if (value === 1) await first;
  }, (value) => {
    saved.push(value);
    finish();
  }, (error) => errors.push(error));
  queue.submit(1);
  queue.submit(2);
  const error = new Error("save failed");
  reject(error);
  await finished;
  expect(errors).toEqual([error]);
  expect(saved).toEqual([2]);
});

test("keeps manual operations ordered between automatic saves", async () => {
  const calls: string[] = [];
  let release = () => {};
  const first = new Promise<void>((resolve) => { release = resolve; });
  let finish = () => {};
  const finished = new Promise<void>((resolve) => { finish = resolve; });
  const queue = createAutosaveQueue(async (value: string) => {
    calls.push(value);
    if (value === "first") await first;
  }, (value) => { if (value === "after") finish(); }, (error) => { throw error; });
  queue.submit("first");
  queue.submit("before");
  const manual = queue.run(async () => { calls.push("manual"); });
  queue.submit("after");
  release();
  await Promise.all([manual, finished]);
  expect(calls).toEqual(["first", "before", "manual", "after"]);
});

test("continues queued writes after a manual operation fails", async () => {
  const errors: unknown[] = [];
  const queue = createAutosaveQueue(async (_value: string) => {}, () => {}, (error) => errors.push(error));
  const failed = queue.run(async () => { throw new Error("manual failed"); });
  const next = queue.run(async () => "saved");
  await expect(failed).rejects.toThrow("manual failed");
  expect(await next).toBe("saved");
  expect(errors).toEqual([]);
});

test("disposes pending automatic saves without discarding an active write", async () => {
  const calls: number[] = [];
  const saved: number[] = [];
  let release = () => {};
  const first = new Promise<void>((resolve) => { release = resolve; });
  let finished = () => {};
  const completed = new Promise<void>((resolve) => { finished = resolve; });
  const queue = createAutosaveQueue(async (value: number) => {
    calls.push(value);
    if (value === 1) {
      await first;
      finished();
    }
  }, (value) => saved.push(value), (error) => { throw error; });
  queue.submit(1);
  queue.submit(2);
  queue.dispose();
  release();
  await completed;
  await Promise.resolve();
  expect(calls).toEqual([1]);
  expect(saved).toEqual([]);
  await expect(queue.run(async () => {})).rejects.toThrow("closed");
});
