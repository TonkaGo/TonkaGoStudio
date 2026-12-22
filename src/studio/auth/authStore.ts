// Auth state of the TonkaGo-Studio: the current user, the CSRF token of
// the session and the actions around login/logout. The CSRF token must be
// refreshed from auth/me after backend session changes.
import { t } from "../i18n";
import { create } from "zustand";

import * as api from "../../api/endpoints";
import type { User } from "../../api/types";
import type { PersistedTab } from "../workspace/tabsStore";

interface AuthState {
  user: User | null;
  csrfToken: string | null;
  // Global permissions of the session user (drives rail/area visibility).
  permissions: string[];
  // Persisted open studio tabs of the session user (profile).
  openTabs: PersistedTab[];
  activeTab: string | null;
  persistTabs: boolean;
  ready: boolean; // false until the first auth/me resolved
  // Pending second factor after a verified first step (password or
  // OIDC): methods the user may still use, plus the masked email.
  pendingTwoFactor: { methods: string[]; emailHint: string } | null;
  login: (username: string, password: string) => Promise<"ok" | "two_factor">;
  verifyEmailCode: (code: string) => Promise<void>;
  loginWithPasskey: (username: string) => Promise<void>;
  clearPendingTwoFactor: () => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

function isTwoFactorRequired(value: unknown): value is { status: string; methods: string[]; email_hint?: string } {
  return Boolean(value) && typeof value === "object" && (value as { status?: string }).status === "two_factor_required";
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  csrfToken: null,
  permissions: [],
  openTabs: [],
  activeTab: null,
  persistTabs: true,
  ready: false,
  pendingTwoFactor: null,

  login: async (username, password) => {
    try {
      const session = await api.login(username, password);
      // The first factor succeeds with HTTP 200 before a session exists.
      if ("status" in session && session.status === "two_factor_required") {
        set({ user: null, csrfToken: null, pendingTwoFactor: { methods: session.methods, emailHint: session.email_hint ?? "" }, ready: true });
        return "two_factor";
      }
      if (!("user" in session) || !session.user || !session.csrf_token) throw new Error("Invalid login response");
      set({ user: session.user, csrfToken: session.csrf_token, permissions: session.permissions ?? [], openTabs: (session.user.open_tabs ?? []) as PersistedTab[], activeTab: session.user.active_tab ?? null, persistTabs: session.user.persist_tabs ?? true, ready: true, pendingTwoFactor: null });
      return "ok";
    } catch (err) {
      const pending = (err as { payload?: unknown })?.payload;
      if (isTwoFactorRequired(pending)) {
        set({ pendingTwoFactor: { methods: pending.methods ?? [], emailHint: pending.email_hint ?? "" }, ready: true });
        return "two_factor";
      }
      throw err;
    }
  },

  verifyEmailCode: async (code) => {
    const session = await api.verifyEmailCode(code);
    set({ user: session.user, csrfToken: session.csrf_token, permissions: session.permissions ?? [], openTabs: (session.user.open_tabs ?? []) as PersistedTab[], activeTab: session.user.active_tab ?? null, persistTabs: session.user.persist_tabs ?? true, ready: true, pendingTwoFactor: null });
  },

  loginWithPasskey: async (username) => {
    const { loginWithPasskey } = await import("./passkey");
    const response = await loginWithPasskey(username);
    if (!response.ok) {
      throw new Error("passkey_failed");
    }
    const session = (await response.json()) as { user: User; csrf_token: string; permissions?: string[] };
    set({ user: session.user, csrfToken: session.csrf_token, permissions: session.permissions ?? [], openTabs: (session.user.open_tabs ?? []) as PersistedTab[], activeTab: session.user.active_tab ?? null, persistTabs: session.user.persist_tabs ?? true, ready: true, pendingTwoFactor: null });
  },

  clearPendingTwoFactor: () => set({ pendingTwoFactor: null }),

  logout: async () => {
    const token = get().csrfToken;
    if (!token) {
      throw new Error(t("login.logout_csrf_missing"));
    }
    await api.logout(token);
    set({ user: null, csrfToken: null, permissions: [], openTabs: [], activeTab: null, persistTabs: true, ready: true });
    // Tabs, uploads, the error log and other per-user stores live in
    // memory: a reload drops all of them, so nothing of this user
    // stays visible to the next one in this browser tab.
    window.location.reload();
  },

  refresh: async () => {
    try {
      const session = await api.me();
      set({ user: session.user, csrfToken: session.csrf_token, permissions: session.permissions ?? [], openTabs: (session.user.open_tabs ?? []) as PersistedTab[], activeTab: session.user.active_tab ?? null, persistTabs: session.user.persist_tabs ?? true, ready: true });
    } catch {
      set({ user: null, csrfToken: null, permissions: [], openTabs: [], activeTab: null, persistTabs: true, ready: true });
    }
  },

  // permission may list alternatives separated by "|" (bundle
  // declarations such as "ai.images|ai.manage"): one suffices.
  hasPermission: (permission) => {
    const state = get();
    if (state.user?.is_admin) return true;
    return permission.split("|").some((key) => key.trim() !== "" && state.permissions.includes(key.trim()));
  },
}));

// A different user signing in within the same page (after the session
// expired) must not inherit the previous user's in-memory state:
// reload to start clean under the new session.
let lastUserId: number | null = null;
useAuthStore.subscribe((state) => {
  const id = state.user?.id ?? null;
  if (id === null) return;
  if (lastUserId !== null && id !== lastUserId) {
    window.location.reload();
    return;
  }
  lastUserId = id;
});

// Re-read the CSRF token when a request was rejected with 401 but a
// session still exists (token rotation safety net).
export function csrfToken(): string | null {
  return useAuthStore.getState().csrfToken;
}
