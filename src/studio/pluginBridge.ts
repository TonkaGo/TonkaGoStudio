// Plugin bridge: bundles run their admin UIs in same-origin iframes
// (/admin/plugins/<key>/...). This module is the studio side of the
// postMessage protocol: plugin pages request studio services
// (session info, toasts, tree refresh, opening elements, element
// selector) and receive structured answers (ARCHITECTURE.md
// §Erweiterbarkeit, D3).
//
// Security: requests are only accepted from same-origin plugin frames
// (origin check) and only with the protocol envelope; the CSRF token
// is never part of the session info.

export const BRIDGE_FLAG = "tonkago-bridge";
export const BRIDGE_VERSION = 1;

export interface BridgeRequest {
  [BRIDGE_FLAG]: true;
  version: number;
  action: string;
  nonce: string;
  reply?: string;
  ok?: boolean;
  payload?: unknown;
  message?: string;
}

export interface BridgeSession {
  user_id: number;
  username: string;
  display_name: string;
  is_admin: boolean;
  perspective: string;
  permissions: string[];
}

export interface PickedElement {
  kind: string;
  id: number;
  path: string;
}

export interface ConfirmOptions {
  title?: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface BridgeHost {
  session: () => BridgeSession | null;
  toast: (message: string, kind: string) => void;
  refreshTrees: () => void;
  openElement: (kind: string, id: number) => void;
  selectElement: (kinds: string[], types: Record<string, string[]>) => Promise<PickedElement | null>;
  confirm: (message: string, options: ConfirmOptions) => Promise<boolean>;
}

let host: BridgeHost | null = null;

function isBridgeEnvelope(data: unknown): data is BridgeRequest {
  return (
    typeof data === "object" && data !== null && (data as BridgeRequest)[BRIDGE_FLAG] === true
  );
}

function respond(source: Window, nonce: string, ok: boolean, payload?: unknown, message?: string): void {
  source.postMessage(
    {
      [BRIDGE_FLAG]: true,
      version: BRIDGE_VERSION,
      reply: nonce,
      ok,
      payload,
      message,
    },
    window.location.origin,
  );
}

export function initPluginBridge(bridgeHost: BridgeHost): () => void {
  host = bridgeHost;
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin || !isBridgeEnvelope(event.data)) {
      return;
    }
    const request = event.data;
    if (request.reply) {
      // Replies come from the studio, never from a plugin frame.
      return;
    }
    const source = event.source as Window | null;
    if (!source) {
      return;
    }
    const respondWith = (ok: boolean, payload?: unknown, message?: string) =>
      respond(source, request.nonce, ok, payload, message);
    switch (request.action) {
      case "ping":
        respondWith(true, { version: BRIDGE_VERSION });
        break;
      case "session":
        respondWith(true, host?.session() ?? null);
        break;
      case "toast": {
        const payload = (request.payload ?? {}) as { message?: unknown; kind?: unknown };
        const message = typeof payload.message === "string" ? payload.message : "";
        if (!message) {
          respondWith(false, null, "toast requires a message");
          break;
        }
        host?.toast(message, typeof payload.kind === "string" ? payload.kind : "info");
        respondWith(true);
        break;
      }
      case "confirm": {
        // Plugin frames are sandboxed without modals, so window.confirm
        // never shows there; the studio asks in its own dialog.
        const payload = (request.payload ?? {}) as { message?: unknown; title?: unknown; confirm_label?: unknown; danger?: unknown };
        if (typeof payload.message !== "string" || !payload.message || !host) {
          respondWith(false, null, "confirm requires a message");
          break;
        }
        host
          .confirm(payload.message, {
            title: typeof payload.title === "string" ? payload.title : undefined,
            confirmLabel: typeof payload.confirm_label === "string" ? payload.confirm_label : undefined,
            danger: payload.danger === true,
          })
          .then((confirmed) => respondWith(true, confirmed))
          .catch((err: unknown) => respondWith(false, null, String(err)));
        break;
      }
      case "refresh":
        host?.refreshTrees();
        respondWith(true);
        break;
      case "open": {
        const payload = (request.payload ?? {}) as { kind?: unknown; id?: unknown };
        const id = Number(payload.id);
        if (typeof payload.kind !== "string" || !["document", "asset", "object"].includes(payload.kind) || !Number.isInteger(id) || id < 1) {
          respondWith(false, null, "open requires kind (document|asset|object) and a numeric id");
          break;
        }
        host?.openElement(payload.kind, id);
        respondWith(true);
        break;
      }
      case "select": {
        const payload = (request.payload ?? {}) as { kinds?: unknown; types?: unknown };
        const kinds = Array.isArray(payload.kinds)
          ? payload.kinds.filter((kind): kind is string => typeof kind === "string")
          : [];
        // Element types per kind, for example { document: ["email"] }.
        const types: Record<string, string[]> = {};
        if (typeof payload.types === "object" && payload.types !== null) {
          for (const [kind, values] of Object.entries(payload.types)) {
            const names = Array.isArray(values) ? values.filter((value): value is string => typeof value === "string") : [];
            if (names.length > 0) types[kind] = names;
          }
        }
        if (!host) {
          respondWith(false, null, "bridge not ready");
          break;
        }
        host
          .selectElement(kinds, types)
          .then((picked) => respondWith(true, picked))
          .catch((err: unknown) => respondWith(false, null, String(err)));
        break;
      }
      default:
        respondWith(false, null, `unknown action: ${request.action}`);
    }
  };
  window.addEventListener("message", onMessage);
  return () => {
    window.removeEventListener("message", onMessage);
    host = null;
  };
}

// callPluginApi is the bundle-side helper (documented in docs/bundles.md):
// a plugin page posts a request to the parent studio and awaits the
// structured answer.
export function callPluginApi<T>(action: string, payload?: unknown, timeoutMs = 15000): Promise<T> {
  return new Promise((resolve, reject) => {
    if (window.parent === window) {
      reject(new Error("not embedded"));
      return;
    }
    const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onReply);
      reject(new Error("bridge timeout"));
    }, timeoutMs);
    const onReply = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !isBridgeEnvelope(event.data)) {
        return;
      }
      const reply = event.data;
      if (reply.reply !== nonce) {
        return;
      }
      window.clearTimeout(timer);
      window.removeEventListener("message", onReply);
      if (reply.ok) {
        resolve(reply.payload as T);
      } else {
        reject(new Error(reply.message ?? "bridge error"));
      }
    };
    window.addEventListener("message", onReply);
    window.parent.postMessage(
      { [BRIDGE_FLAG]: true, version: BRIDGE_VERSION, action, nonce, payload },
      window.location.origin,
    );
  });
}
