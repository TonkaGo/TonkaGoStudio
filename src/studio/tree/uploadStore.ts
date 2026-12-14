// Shared upload state for the asset uploads: the progress modal and
// the compact sidebar panel both render from this store, so uploads
// keep running (and stay visible) when the modal is minimized. The
// upload loops dispatch tonkago:upload-* window events; the modal
// component forwards them into the store (single listener site).
// Cancelling dispatches tonkago:upload-cancel, which the asset-tree
// upload loop listens to (AbortController).
import { create } from "zustand";

import { t } from "../i18n";
import { pushErrorToast, useToastStore } from "../ui/toastStore";

export interface UploadEntry {
  file: string;
  index: number;
  status: "pending" | "uploading" | "done" | "error";
  message?: string;
  // Sent fraction 0..1 while uploading (XHR progress events).
  progress?: number;
}

export interface UploadProgressDetail {
  file: string;
  index?: number;
  status: "done" | "error" | "uploading";
  message?: string;
  progress?: number;
}

interface UploadState {
  entries: UploadEntry[];
  active: boolean;
  finished: boolean;
  cancelled: boolean;
  dialogOpen: boolean;
  start: (files: string[]) => void;
  progress: (detail: UploadProgressDetail) => void;
  finish: (cancelled?: boolean) => void;
  cancel: () => void;
  setDialogOpen: (open: boolean) => void;
  dismiss: () => void;
}

export const useUploadStore = create<UploadState>((set, get) => ({
  entries: [],
  active: false,
  finished: false,
  cancelled: false,
  dialogOpen: false,
  start: (files) =>
    set({
      entries: files.map((file, index) => ({ file, index, status: "pending" as const })),
      active: true,
      finished: false,
      cancelled: false,
      dialogOpen: true,
    }),
  progress: (detail) =>
    set((state) => ({
      entries: state.entries.map((entry) => {
        // Prefer the index (duplicate filenames stay distinct), fall
        // back to the filename for older event senders.
        const match = entry.index === detail.index || (detail.index === undefined && entry.file === detail.file);
        if (!match) {
          return entry;
        }
        return {
          ...entry,
          status: detail.status,
          message: detail.message ?? entry.message,
          progress: detail.status === "done" ? 1 : (detail.progress ?? entry.progress ?? 0),
        };
      }),
    })),
  finish: (cancelled = false) => {
    const entries = cancelled
      ? get().entries.map((entry) =>
          entry.status === "done"
            ? entry
            : { ...entry, status: "error" as const, message: entry.message ?? t("assets.upload_cancelled") },
        )
      : get().entries;
    set({ entries, active: false, finished: true, cancelled });
    // Completion feedback as a popup toast (also when the dialog was
    // minimized into the background panel).
    if (typeof window !== "undefined") {
      const done = entries.filter((entry) => entry.status === "done").length;
      const failed = entries.filter((entry) => entry.status === "error").length;
      if (cancelled) {
        useToastStore.getState().push(t("assets.upload_cancelled"), "info");
      } else if (failed > 0) {
        pushErrorToast(t("assets.upload_some_failed", { count: failed, total: entries.length }));
      } else if (done > 0) {
        useToastStore.getState().push(t("assets.upload_all_done", { count: done }), "success");
      }
    }
  },
  cancel: () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("tonkago:upload-cancel"));
    }
  },
  setDialogOpen: (open) => set({ dialogOpen: open }),
  dismiss: () => set({ entries: [], active: false, finished: false, cancelled: false, dialogOpen: false }),
}));
