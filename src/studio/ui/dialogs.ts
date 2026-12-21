// Promise-based modal dialogs of the studio: uiAlert, uiConfirm and
// uiPrompt replace the native window.alert/confirm/prompt. The
// ModalHost (mounted once at the app root) renders the current dialog;
// every dialog resolves its caller's promise.
import { create } from "zustand";
import { t } from "../i18n";

type DialogKind = "alert" | "confirm" | "prompt";

type DialogValue = string | boolean | null;

export interface DialogSpec {
  id: number;
  kind: DialogKind;
  title?: string;
  message: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Prompt only: "password" masks the input (step-up confirmation). */
  inputType?: "text" | "password";
  resolve: (value: DialogValue) => void;
}

interface DialogState {
  queue: DialogSpec[];
  push: (spec: DialogSpec) => void;
}

export const useDialogStore = create<DialogState>((set) => ({
  queue: [],
  push: (spec) => set((state) => ({ queue: [...state.queue, spec] })),
}));

let counter = 0;

function open(spec: Omit<DialogSpec, "id" | "resolve">): Promise<DialogValue> {
  return new Promise((resolve) => {
    counter++;
    useDialogStore.getState().push({ ...spec, id: counter, resolve });
  });
}

// uiAlert shows a message with a single OK button.
export function uiAlert(message: string, options?: { title?: string; confirmLabel?: string }): Promise<void> {
  return open({ kind: "alert", message, ...options }).then(() => undefined);
}

// uiConfirm asks yes/no and resolves true when confirmed.
export function uiConfirm(
  message: string,
  options?: { title?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean },
): Promise<boolean> {
  return open({ kind: "confirm", message, ...options }).then((value) => value === true);
}

// Keep the warning text and actual deletion with the caller.
export function uiConfirmDelete(message: string, title = t("common.delete")): Promise<boolean> {
  return uiConfirm(message, { title, confirmLabel: t("common.delete"), danger: true });
}

// uiPrompt asks for a text; resolving null means cancelled.
export function uiPrompt(
  message: string,
  defaultValue = "",
  options?: { title?: string; confirmLabel?: string; inputType?: "text" | "password" },
): Promise<string | null> {
  return open({ kind: "prompt", message, defaultValue, ...options }).then((value) =>
    typeof value === "string" ? value : null,
  );
}
