// Edit lock hook (editor-style): acquires the advisory lock on the
// first edit of a tab, renews it while held, releases it on unmount
// and surfaces a foreign holder as a takeover prompt.
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, apiFetch, apiUrl } from "../api/client";
import type { ElementKind } from "../api/elements";
import { useAuthStore } from "./auth/authStore";
import { t } from "./i18n";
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
  const active = useTabsStore((state) => state.activeKey === `${kind}:${id}`);
  const dirty = useTabsStore((state) => (state.tabs.find((tab) => tab.key === `${kind}:${id}`)?.dirty ?? false));
  const [foreignHolder, setForeignHolder] = useState<string | null>(null);
  const [holdingLock, setHoldingLock] = useState(false);
  const holdingRef = useRef(false);
  const tokenRef = useRef(csrfToken);
  tokenRef.current = csrfToken;

  const path = `/elements/${kind}/${id}/editlock`;

  const generation = useRef(0);
  const acquired = useCallback(() => {
    generation.current++;
    setForeignHolder(null);
    setHoldingLock(true);
    holdingRef.current = true;
  }, []);

  const refresh = useCallback(async () => {
    const check = ++generation.current;
    try {
      const response = await apiFetch(path);
      const state = await response.json() as EditLockState;
      if (check !== generation.current) return;
      // A second tab of this account must not release the first tab's lock.
      if (!state.mine) {
        holdingRef.current = false;
        setHoldingLock(false);
      }
      setForeignHolder(state.locked && !state.mine ? state.username || t("lock.other_user") : null);
    } catch {
      // Preserve the last known owner during transient network errors.
    }
  }, [path]);

  useEffect(() => {
    if (!active) return;
    const checkVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    window.addEventListener("focus", checkVisible);
    const timer = window.setInterval(checkVisible, 30000);
    return () => {
      generation.current++;
      window.removeEventListener("focus", checkVisible);
      window.clearInterval(timer);
    };
  }, [active, refresh]);

  const acquire = useCallback(async () => {
    try {
      await apiFetch(path, { method: "POST" }, tokenRef.current ?? "");
      acquired();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) await refresh();
    }
  }, [path, acquired, refresh]);

  useEffect(() => {
    if (dirty && !holdingLock && !foreignHolder) void acquire();
  }, [dirty, holdingLock, foreignHolder, acquire]);

  useEffect(() => {
    if (!holdingLock) return;
    const timer = window.setInterval(() => void acquire(), RENEW_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [holdingLock, acquire]);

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
      .then(acquired)
      .catch(() => void refresh());
  }, [path, acquired, refresh]);

  return { foreignHolder, takeover, holdingLock };
}
