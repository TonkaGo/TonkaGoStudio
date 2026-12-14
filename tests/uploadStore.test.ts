import { expect, test } from "bun:test";
import { useUploadStore } from "../src/studio/tree/uploadStore";

// Background uploads: start/progress/finish transitions drive both
// the modal and the sidebar panel from one store; cancelling marks
// everything unfinished as aborted instead of leaving it hanging.
test("upload store tracks entries by index and finishes cancelled queues", () => {
  const store = useUploadStore.getState();
  store.dismiss();
  store.start(["1. a.jpg", "2. a.jpg", "3. b.mp4"]);

  let state = useUploadStore.getState();
  expect(state.active).toBe(true);
  expect(state.dialogOpen).toBe(true);
  expect(state.entries.map((entry) => entry.status)).toEqual(["pending", "pending", "pending"]);

  store.progress({ file: "1. a.jpg", index: 0, status: "uploading", progress: 0.5 });
  store.progress({ file: "1. a.jpg", index: 0, status: "done" });
  // Duplicate filenames stay distinct via the index.
  store.progress({ file: "2. a.jpg", index: 1, status: "error", message: "boom" });

  state = useUploadStore.getState();
  expect(state.entries[0].status).toBe("done");
  expect(state.entries[0].progress).toBe(1);
  expect(state.entries[1].status).toBe("error");
  expect(state.entries[1].message).toBe("boom");
  expect(state.entries[2].status).toBe("pending");

  store.finish(true);
  state = useUploadStore.getState();
  expect(state.active).toBe(false);
  expect(state.finished).toBe(true);
  expect(state.cancelled).toBe(true);
  // Done stays done; the still-queued file is marked aborted, the
  // earlier real error keeps its own message.
  expect(state.entries[0].status).toBe("done");
  expect(state.entries[1].message).toBe("boom");
  expect(state.entries[2].status).toBe("error");
  expect(state.entries[2].message).toBeTruthy();
  expect(state.entries[2].message).not.toBe("boom");

  store.dismiss();
  state = useUploadStore.getState();
  expect(state.entries).toEqual([]);
  expect(state.dialogOpen).toBe(false);
});
