// Auth state of the TonkaGo-Studio: the current user, the CSRF token of
// the session and the actions around login/logout. The CSRF token must be
// refreshed from auth/me after backend session changes.
import { t } from "../i18n";
import { create } from "zustand";

import * as api from "../../api/endpoints";
import type { User } from "../../api/types";

interface AuthState {
  user: User | null;
  csrfToken: string | null;
  // Global permissions of the session user (drives rail/area visibility).
  permissions: string[];
  ready: boolean; // false until the first auth/me resolved
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  csrfToken: null,
  permissions: [],
  ready: false,

  login: async (username, password) => {
    const session = await api.login(username, password);
    set({ user: session.user, csrfToken: session.csrf_token, permissions: session.permissions ?? [], ready: true });
  },

  logout: async () => {
    const token = get().csrfToken;
    if (!token) {
      throw new Error(t("login.logout_csrf_missing"));
    }
    await api.logout(token);
    set({ user: null, csrfToken: null, permissions: [], ready: true });
  },

  refresh: async () => {
    try {
      const session = await api.me();
      set({ user: session.user, csrfToken: session.csrf_token, permissions: session.permissions ?? [], ready: true });
    } catch {
      set({ user: null, csrfToken: null, permissions: [], ready: true });
    }
  },

  hasPermission: (permission) => {
    const state = get();
    return Boolean(state.user?.is_admin) || state.permissions.includes(permission);
  },
}));

// Re-read the CSRF token when a request was rejected with 401 but a
// session still exists (token rotation safety net).
export function csrfToken(): string | null {
  return useAuthStore.getState().csrfToken;
}
