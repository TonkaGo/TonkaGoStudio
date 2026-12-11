// Per-user studio rail pinning: the ordered list of admin/plugin
// rail keys the current user pinned to the left icon rail. Stored
// on the profile (PUT /auth/me/rail), so every user has their own
// rail; visibility still follows the user's rights at render time.
import { create } from "zustand";

import { apiJson } from "../api/client";
import { useAuthStore } from "./auth/authStore";

interface RailPinsState {
  pinned: string[];
  loadedFor: number | null;
  syncFromUser: (userId: number | null, pinned: string[] | undefined) => void;
  pin: (key: string) => void;
  unpin: (key: string) => void;
  move: (key: string, direction: -1 | 1) => void;
  reorder: (fromIndex: number, toIndex: number) => void;
  persist: (pinned: string[]) => void;
}

export function moveRailKey(keys: string[], key: string, direction: -1 | 1): string[] {
  const index = keys.indexOf(key);
  if (index < 0) return keys;
  const target = index + direction;
  if (target < 0 || target >= keys.length) return keys;
  const next = [...keys];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function reorderRailKeys(keys: string[], fromIndex: number, toIndex: number): string[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= keys.length || toIndex >= keys.length) {
    return keys;
  }
  const next = [...keys];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export const useRailPins = create<RailPinsState>((set, get) => ({
  pinned: [],
  loadedFor: null,

  syncFromUser: (userId, pinned) => {
    if (userId === null) {
      if (get().loadedFor !== null) set({ pinned: [], loadedFor: null });
      return;
    }
    if (get().loadedFor !== userId) {
      set({ pinned: pinned ?? [], loadedFor: userId });
    }
  },

  pin: (key) => {
    const current = get().pinned;
    if (current.includes(key)) return;
    const next = [...current, key];
    set({ pinned: next });
    get().persist(next);
  },

  unpin: (key) => {
    const next = get().pinned.filter((item) => item !== key);
    if (next.length === get().pinned.length) return;
    set({ pinned: next });
    get().persist(next);
  },

  move: (key, direction) => {
    const next = moveRailKey(get().pinned, key, direction);
    if (next === get().pinned) return;
    set({ pinned: next });
    get().persist(next);
  },

  reorder: (fromIndex, toIndex) => {
    const next = reorderRailKeys(get().pinned, fromIndex, toIndex);
    if (next === get().pinned) return;
    set({ pinned: next });
    get().persist(next);
  },

  persist: (pinned) => {
    const csrfToken = useAuthStore.getState().csrfToken ?? "";
    void apiJson("/auth/me/rail", {
      method: "PUT",
      body: JSON.stringify({ pinned }),
    }, csrfToken).catch(() => {
      // Best-effort: the optimistic list stays; the next login
      // re-syncs from the profile.
    });
  },
}));
