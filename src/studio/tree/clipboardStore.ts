// Shared tree clipboard (ReferenceCMS-style copy/cut/paste): one entry
// per element kind, kept in a module store so the trees and their
// context menus all see the same state. Copy stores the source id;
// paste calls the backend copy endpoint. Cut stores the source id
// and paste moves it instead (the existing move endpoints).
import { create } from "zustand";

export type ClipboardKind = "document" | "asset" | "object";

export interface ClipboardEntry {
  kind: ClipboardKind;
  id: number;
  // Display name for toasts ("foo" wurde kopiert …).
  name: string;
  mode: "copy" | "cut";
}

interface ClipboardState {
  entries: Partial<Record<ClipboardKind, ClipboardEntry>>;
  set: (entry: ClipboardEntry) => void;
  clear: (kind: ClipboardKind) => void;
}

export const useClipboardStore = create<ClipboardState>((set) => ({
  entries: {},
  set: (entry) =>
    set((state) => ({ entries: { ...state.entries, [entry.kind]: entry } })),
  clear: (kind) =>
    set((state) => {
      const entries = { ...state.entries };
      delete entries[kind];
      return { entries };
    }),
}));

/** The clipboard entry for a kind, if any (reactive). */
export function useClipboardEntry(kind: ClipboardKind): ClipboardEntry | undefined {
  return useClipboardStore((state) => state.entries[kind]);
}
