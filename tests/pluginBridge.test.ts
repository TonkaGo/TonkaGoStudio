// Plugin bridge protocol: the studio answers same-origin requests from
// plugin iframes with structured replies (session without CSRF token,
// toasts, tree refresh, element opening and the selector promise).
// The module talks to the global window; the test installs a minimal
// shim (bun test runs without DOM).
import { afterEach, describe, expect, test } from "bun:test";

import {

  BRIDGE_FLAG,
  BRIDGE_VERSION,
  initPluginBridge,
  type BridgeRequest,
} from "../src/studio/pluginBridge";

import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "recyclebin.element": "Element",
  },
}));

interface Captured {
  handlers: Map<string, Set<(event: MessageEvent) => void>>;
  parentMessages: BridgeRequest[];
  original: PropertyDescriptor | undefined;
}

let captured: Captured | null = null;

function installFakeWindow(): void {
  const state: Captured = {
    handlers: new Map(),
    parentMessages: [],
    original: Object.getOwnPropertyDescriptor(globalThis, "window"),
  };
  captured = state;
  const fakeWindow = {
    addEventListener: (type: string, handler: EventListenerOrEventListenerObject) => {
      const set = state.handlers.get(type) ?? new Set();
      set.add(handler as (event: MessageEvent) => void);
      state.handlers.set(type, set);
    },
    removeEventListener: (type: string, handler: EventListenerOrEventListenerObject) => {
      state.handlers.get(type)?.delete(handler as (event: MessageEvent) => void);
    },
    postMessage: (message: unknown) => {
      state.parentMessages.push(message as BridgeRequest);
    },
    location: { origin: "http://localhost:5173" },
    parent: {},
  };
  (globalThis as Record<string, unknown>).window = fakeWindow;
}

function restoreWindow(): void {
  if (!captured) {
    return;
  }
  if (captured.original) {
    Object.defineProperty(globalThis, "window", captured.original);
  } else {
    delete (globalThis as Record<string, unknown>).window;
  }
  captured = null;
}

function deliverToHost(request: Partial<BridgeRequest>): { ok: boolean; payload?: unknown; message?: string }[] {
  const replies: { ok: boolean; payload?: unknown; message?: string }[] = [];
  const fakeSource = {
    postMessage: (message: unknown) => {
      const reply = message as BridgeRequest;
      replies.push({ ok: Boolean(reply.ok), payload: reply.payload, message: reply.message });
    },
  } as unknown as Window;
  const handlers = captured?.handlers.get("message");
  if (!handlers) {
    throw new Error("no message listener installed");
  }
  const envelope: BridgeRequest = {
    [BRIDGE_FLAG]: true,
    version: BRIDGE_VERSION,
    action: "ping",
    nonce: "n1",
    ...request,
  } as BridgeRequest;
  handlers.forEach((handler) => {
    // Bun's MessageEvent validates the source type; the bridge only
    // reads it, so the fake source is defined on the instance.
    const event = new MessageEvent("message", { data: envelope, source: null, origin: "http://localhost:5173" });
    Object.defineProperty(event, "source", { value: fakeSource });
    handler(event);
  });
  return replies;
}

afterEach(() => {
  restoreWindow();
});

describe("plugin bridge", () => {
  test("answers session requests without the CSRF token", () => {
    installFakeWindow();
    const stop = initPluginBridge({
      session: () => ({ user_id: 7, username: "admin", display_name: "Admin", is_admin: true, perspective: "content", permissions: [] }),
      toast: () => {},
      refreshTrees: () => {},
      confirm: async () => false,
      openElement: () => {},
      selectElement: async () => null,
    });
    const replies = deliverToHost({ action: "session", nonce: "s1" });
    expect(replies).toHaveLength(1);
    expect(replies[0].ok).toBe(true);
    const payload = replies[0].payload as Record<string, unknown>;
    expect(payload.user_id).toBe(7);
    expect("csrf" in payload).toBe(false);
    stop();
  });

  test("forwards toasts, refresh and open calls to the host", () => {
    installFakeWindow();
    const calls: string[] = [];
    const stop = initPluginBridge({
      session: () => null,
      toast: (message) => calls.push(`toast:${message}`),
      refreshTrees: () => calls.push("refresh"),
      confirm: async () => false,
      openElement: (kind, id) => calls.push(`open:${kind}:${id}`),
      selectElement: async () => null,
    });
    deliverToHost({ action: "toast", nonce: "t1", payload: { message: "Hallo", kind: "error" } });
    deliverToHost({ action: "refresh", nonce: "t2" });
    deliverToHost({ action: "open", nonce: "t3", payload: { kind: "object", id: 12 } });
    expect(calls).toEqual(["toast:Hallo", "refresh", "open:object:12"]);
    stop();
  });

  test("rejects requests from another origin and unknown actions", () => {
    installFakeWindow();
    const stop = initPluginBridge({
      session: () => null,
      toast: () => {},
      refreshTrees: () => {},
      confirm: async () => false,
      openElement: () => {},
      selectElement: async () => null,
    });
    // Foreign origin: the listener ignores the event entirely.
    const foreign = new MessageEvent("message", {
      data: { [BRIDGE_FLAG]: true, version: 1, action: "session", nonce: "x" } as BridgeRequest,
      source: null,
      origin: "https://evil.example",
    });
    Object.defineProperty(foreign, "source", { value: { postMessage: () => {} } });
    captured?.handlers.get("message")?.forEach((handler) => handler(foreign));
    // Unknown action: structured rejection.
    const replies = deliverToHost({ action: "exploit", nonce: "u1" });
    expect(replies).toHaveLength(1);
    expect(replies[0].ok).toBe(false);
    stop();
  });

  test("open validates the payload", () => {
    installFakeWindow();
    let opened = 0;
    const stop = initPluginBridge({
      session: () => null,
      toast: () => {},
      refreshTrees: () => {},
      confirm: async () => false,
      openElement: () => {
        opened += 1;
      },
      selectElement: async () => null,
    });
    const replies = [
      ...deliverToHost({ action: "open", nonce: "o1", payload: { kind: "object", id: "abc" } }),
      ...deliverToHost({ action: "open", nonce: "o2", payload: { kind: "object", id: 0 } }),
      ...deliverToHost({ action: "open", nonce: "o3", payload: { kind: "planet", id: 1 } }),
    ];
    expect(opened).toBe(0);
    expect(replies.every((reply) => !reply.ok)).toBe(true);
    stop();
  });

  test("confirm asks the studio and returns the answer", async () => {
    installFakeWindow();
    const asked: unknown[] = [];
    const stop = initPluginBridge({
      session: () => null,
      toast: () => {},
      refreshTrees: () => {},
      confirm: async (message, options) => {
        asked.push([message, options]);
        return true;
      },
      openElement: () => {},
      selectElement: async () => null,
    });
    const replies = deliverToHost({ action: "confirm", nonce: "q1", payload: { message: "Löschen?", confirm_label: "Ja", danger: true } });
    const invalid = deliverToHost({ action: "confirm", nonce: "q2", payload: {} });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(asked).toEqual([["Löschen?", { title: undefined, confirmLabel: "Ja", danger: true }]]);
    expect(replies).toEqual([{ ok: true, payload: true, message: undefined }]);
    expect(invalid[0].ok).toBe(false);
    stop();
  });

  test("selector answers resolve with the picked element", async () => {
    installFakeWindow();
    let resolveSelection: (picked: { kind: string; id: number; path: string } | null) => void = () => {};
    const stop = initPluginBridge({
      session: () => null,
      toast: () => {},
      refreshTrees: () => {},
      confirm: async () => false,
      openElement: () => {},
      selectElement: () => new Promise((resolve) => { resolveSelection = resolve; }),
    });
    // The reply arrives only after the host component picks.
    const replies = deliverToHost({ action: "select", nonce: "c1", payload: { kinds: ["object"] } });
    resolveSelection({ kind: "object", id: 9, path: "/object" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(replies).toHaveLength(1);
    expect(replies[0].ok).toBe(true);
    const payload = replies[0].payload as Record<string, unknown>;
    expect(payload.id).toBe(9);
    stop();
  });

  test("select passes valid element types to the selector", () => {
    installFakeWindow();
    const asked: unknown[] = [];
    const stop = initPluginBridge({
      session: () => null,
      toast: () => {},
      refreshTrees: () => {},
      confirm: async () => false,
      openElement: () => {},
      selectElement: async (kinds, types) => {
        asked.push([kinds, types]);
        return null;
      },
    });
    deliverToHost({ action: "select", nonce: "f1", payload: { kinds: ["document"], types: { document: ["email", 5], asset: "image" } } });
    deliverToHost({ action: "select", nonce: "f2", payload: { kinds: ["document"] } });
    expect(asked).toEqual([[["document"], { document: ["email"] }], [["document"], {}]]);
    stop();
  });
});
