// Shared toast store: the plugin bridge and the studio SDK both raise
// toasts in the same stack (ARCHITECTURE.md §Erweiterbarkeit).
import { create } from "zustand";

export interface ToastEntry {
  id: number;
  message: string;
  kind: string;
}

interface ToastState {
  toasts: ToastEntry[];
  push: (message: string, kind?: string) => void;
  dismiss: (id: number) => void;
}

let toastCounter = 0;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (message, kind = "info") => {
    toastCounter += 1;
    const id = toastCounter;
    set((state) => ({ toasts: [...state.toasts, { id, message, kind }] }));
    window.setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
    }, 4000);
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}));
