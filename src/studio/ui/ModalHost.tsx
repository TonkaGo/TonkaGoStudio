// ModalHost renders the dialogs queued by uiAlert/uiConfirm/uiPrompt
// (dialogs.ts) one after another; mounted once at the app root.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { useDialogStore, type DialogSpec } from "./dialogs";

export function ModalHost() {
  const queue = useDialogStore((state) => state.queue);
  const current = queue[0] ?? null;
  const hasDialog = current !== null;

  useLayoutEffect(() => {
    if (!hasDialog) return;
    const previousFocus = document.activeElement;
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [hasDialog]);

  if (!current) {
    return null;
  }
  return <DialogModal key={current.id} spec={current} />;
}

function DialogModal({ spec }: { spec: DialogSpec }) {
  const [value, setValue] = useState(spec.defaultValue ?? "");
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();

  const finish = (result: string | boolean | null) => {
    spec.resolve(result);
    useDialogStore.setState((state) => ({ queue: state.queue.filter((entry) => entry.id !== spec.id) }));
  };

  useEffect(() => {
    if (spec.kind === "prompt") {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (spec.kind === "confirm") {
      cancelRef.current?.focus();
    } else {
      confirmRef.current?.focus();
    }
  }, [spec.kind]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      finish(spec.kind === "confirm" ? false : null);
    } else if (event.key === "Enter" && event.target === inputRef.current) {
      event.preventDefault();
      finish(value);
    } else if (event.key === "Tab") {
      const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)"));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const confirmLabel = spec.confirmLabel ?? (spec.kind === "alert" ? "OK" : "OK");
  const cancelLabel = spec.cancelLabel ?? "Abbrechen";
  const danger = spec.danger ?? false;

  return (
    <div className="modal-overlay" onMouseDown={() => finish(spec.kind === "confirm" ? false : null)}>
      <div
        className={`modal-card ${danger ? "modal-danger" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={spec.title ? titleId : undefined}
        aria-label={spec.title ? undefined : spec.kind === "confirm" ? "Bestätigung" : spec.kind === "prompt" ? "Eingabe" : "Hinweis"}
        aria-describedby={messageId}
        onKeyDown={onKeyDown}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {spec.title && <h3 id={titleId} className="modal-title">{spec.title}</h3>}
        <p id={messageId} className="modal-message">{spec.message}</p>
        {spec.kind === "prompt" && (
          <input
            ref={inputRef}
            className="modal-input"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        )}
        <div className="modal-actions">
          {spec.kind !== "alert" && (
            <button ref={cancelRef} type="button" onClick={() => finish(spec.kind === "confirm" ? false : null)}>
              {cancelLabel}
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            className={danger ? "modal-confirm-danger" : "modal-confirm"}
            onClick={() => finish(spec.kind === "confirm" ? true : spec.kind === "prompt" ? value : true)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
