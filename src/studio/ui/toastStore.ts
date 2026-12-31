// Shared toast store: the plugin bridge and the studio SDK both raise
// toasts in the same stack (ARCHITECTURE.md §Erweiterbarkeit).
// Error and warning toasts stay longer. Errors may carry a detail line
// and are always mirrored into the persistent error log (errorLogStore)
// so they can be re-read in the log panel after they vanished.
import { create } from "zustand";

import { useErrorLogStore } from "./errorLogStore";

interface ToastEntry {
  id: number;
  message: string;
  kind: string;
  detail?: string;
}

interface ToastState {
  toasts: ToastEntry[];
  push: (message: string, kind?: string, detail?: string) => void;
  dismiss: (id: number) => void;
}

let toastCounter = 0;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (message, kind = "info", detail) => {
    toastCounter += 1;
    const id = toastCounter;
    const fullDetail = detail && detail !== message ? detail : undefined;
    set((state) => ({ toasts: [...state.toasts, { id, message, kind, detail: fullDetail }] }));
    if (kind === "error") {
      useErrorLogStore.getState().append(message, fullDetail);
    }
    window.setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
    }, kind === "error" || kind === "warning" ? 8000 : 4000);
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}));

// pushErrorToast is the one entry point for failures: short title,
// optional technical/raw detail line, always logged.
export function pushErrorToast(message: string, detail?: string): void {
  useToastStore.getState().push(message, "error", detail);
}
