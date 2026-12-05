// Edit lock hook (ReferenceCMS-style): acquires the advisory lock on the
// first edit of a tab, renews it while held, releases it on unmount
// and surfaces a foreign holder as a takeover prompt.
import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch, apiUrl } from "../api/client";
import type { ElementKind } from "../api/elements";
import { useAuthStore } from "./auth/authStore";
import { useTabsStore } from "./workspace/tabsStore";

interface EditLockState {
  locked: boolean;
  mine: boolean;
  user_id?: number;
  username?: string;
}

const RENEW_INTERVAL_MS = 5 * 60 * 1000;

export function useEditLock(kind: ElementKind, id: number) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const dirty = useTabsStore((state) => (state.tabs.find((tab) => tab.key === state.activeKey)?.dirty ?? false));
  const [foreignHolder, setForeignHolder] = useState<string | null>(null);
  const [holdingLock, setHoldingLock] = useState(false);
  const holdingRef = useRef(false);
  const tokenRef = useRef(csrfToken);
  tokenRef.current = csrfToken;

  const path = `/elements/${kind}/${id}/editlock`;

  // Initial check: a foreign holder becomes a takeover prompt.
  useEffect(() => {
    let cancelled = false;
    void apiFetch(path)
      .then((response) => response.json() as Promise<EditLockState>)
      .then((state) => {
        if (cancelled) {
          return;
        }
        if (state.locked && !state.mine) {
          setForeignHolder(state.username || "ein anderer Benutzer");
        } else if (state.locked && state.mine) {
          setHoldingLock(true);
          holdingRef.current = true;
        }
      })
      .catch(() => {
        // Lock service unavailable — edit freely.
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  // Acquire on the clean → dirty transition.
  const prevDirty = useRef(false);
  useEffect(() => {
    if (dirty && !prevDirty.current && !holdingRef.current && foreignHolder === null) {
      void apiFetch(path, { method: "POST" }, tokenRef.current ?? "")
        .then(() => {
          setHoldingLock(true);
          holdingRef.current = true;
        })
        .catch(() => {
          // The lock stays optional; saving still goes through rights.
        });
    }
    prevDirty.current = dirty;
  }, [dirty, foreignHolder, path]);

  // Renewal while held.
  useEffect(() => {
    if (!holdingLock) {
      return;
    }
    const timer = window.setInterval(() => {
      void apiFetch(path, { method: "POST" }, tokenRef.current ?? "").catch(() => undefined);
    }, RENEW_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [holdingLock, path]);

  // Release on unmount (keepalive so the tab close survives it).
  useEffect(() => {
    return () => {
      if (!holdingRef.current) {
        return;
      }
      void fetch(apiUrl(path), {
        method: "DELETE",
        credentials: "include",
        keepalive: true,
        headers: tokenRef.current ? { "X-CSRF-Token": tokenRef.current } : undefined,
      }).catch(() => undefined);
      holdingRef.current = false;
    };
  }, [path]);

  // Takeover releases the foreign lock and acquires it.
  const takeover = useCallback(() => {
    void apiFetch(`${path}/takeover`, { method: "POST" }, tokenRef.current ?? "")
      .then(() => {
        setForeignHolder(null);
        setHoldingLock(true);
        holdingRef.current = true;
      })
      .catch(() => undefined);
  }, [path]);

  return { foreignHolder, takeover, holdingLock };
}
