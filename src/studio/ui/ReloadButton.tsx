import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { uiConfirm } from "./dialogs";
import { Icon } from "./Icon";

// ReloadButton: the round reload control in the action footer. One
// behaviour everywhere: unsaved changes are confirmed before they are
// thrown away, the icon spins while the reload runs (awaits a returned
// promise, otherwise a short minimum so the click is visible), and a
// double click does not start a second reload.

export interface ReloadButtonProps {
  onReload: () => unknown;
  dirty?: boolean;
  disabled?: boolean;
  label?: string;
}

const MIN_SPIN_MS = 450;

export function ReloadButton({ onReload, dirty, disabled, label }: ReloadButtonProps) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const text = label ?? t("common.reload");

  const run = async () => {
    if (busy) return;
    if (dirty && !(await uiConfirm(t("common.reload_discard_confirm"), { title: text, confirmLabel: text, danger: true }))) {
      return;
    }
    setBusy(true);
    const started = Date.now();
    try {
      await onReload();
    } catch {
      // the reload reports its own errors (toasts)
    } finally {
      const rest = MIN_SPIN_MS - (Date.now() - started);
      if (rest > 0) await new Promise((resolve) => window.setTimeout(resolve, rest));
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className={`document-footer-reload${busy ? " is-busy" : ""}`}
      aria-label={text}
      aria-busy={busy || undefined}
      title={text}
      disabled={disabled}
      onClick={() => void run()}
    >
      <Icon name="refresh" aria-hidden />
    </button>
  );
}
