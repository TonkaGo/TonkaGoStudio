import { expect, test } from "bun:test";
import { findActiveToastHost } from "../src/studio/ui/ToastStack";

// Every mounted document tab carries a toast host, but inactive
// tabs sit in [hidden] containers — the stack must portal into the
// first *visible* host or toasts render invisibly.
function fakeHost(connected: boolean, hidden: boolean): HTMLElement {
  return {
    isConnected: connected,
    closest: (selector: string) => (hidden && selector === "[hidden]" ? {} : null),
  } as unknown as HTMLElement;
}

function fakeRoot(candidates: HTMLElement[]): ParentNode {
  return { querySelectorAll: () => candidates } as unknown as ParentNode;
}

test("findActiveToastHost skips hidden and disconnected hosts", () => {
  const hidden = fakeHost(true, true);
  const disconnected = fakeHost(false, false);
  const visible = fakeHost(true, false);
  expect(findActiveToastHost(fakeRoot([hidden, disconnected, visible]))).toBe(visible);
});

test("findActiveToastHost returns null when no host is visible", () => {
  expect(findActiveToastHost(fakeRoot([fakeHost(true, true)]))).toBeNull();
  expect(findActiveToastHost(fakeRoot([]))).toBeNull();
});
