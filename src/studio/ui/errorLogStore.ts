// Persistent studio error log: every error toast is also appended
// here (newest first, capped) so failures can be re-read after the
// toast vanished — the small log panel in the layout lists them.
import { create } from "zustand";

export interface ErrorLogEntry {
  id: number;
  message: string;
  detail?: string;
  at: string;
}

interface ErrorLogState {
  entries: ErrorLogEntry[];
  append: (message: string, detail?: string) => void;
  clear: () => void;
}

let errorCounter = 0;
const MAX_ENTRIES = 50;

export const useErrorLogStore = create<ErrorLogState>((set) => ({
  entries: [],
  append: (message, detail) => {
    errorCounter += 1;
    const entry: ErrorLogEntry = { id: errorCounter, message, detail, at: new Date().toISOString() };
    set((state) => ({ entries: [entry, ...state.entries].slice(0, MAX_ENTRIES) }));
  },
  clear: () => set({ entries: [] }),
}));
