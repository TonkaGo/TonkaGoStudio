// ModalHost renders the dialogs queued by uiAlert/uiConfirm/uiPrompt
// (dialogs.ts) one after another; mounted once at the app root.
import { StudioButton } from "./StudioButton";
import { useT } from "../i18n";
import { useEffect, useId, useRef, useState } from "react";

import { useDialogStore, type DialogSpec } from "./dialogs";
import { Modal } from "./Modal";

export function ModalHost() {
  const queue = useDialogStore((state) => state.queue);
  const current = queue[0] ?? null;
  if (!current) {
    return null;
  }
  return <DialogModal key={current.id} spec={current} />;
}

function DialogModal({ spec }: { spec: DialogSpec }) {
  const t = useT();
  const [value, setValue] = useState(spec.defaultValue ?? "");
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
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

  const confirmLabel = spec.confirmLabel ?? (spec.kind === "alert" ? "OK" : "OK");
  const cancelLabel = spec.cancelLabel ?? t("common.cancel");
  const danger = spec.danger ?? false;

  return (
    <Modal title={spec.title || (spec.kind === "confirm" ? t("dialogs.confirm_title") : spec.kind === "prompt" ? t("dialogs.prompt_title") : t("dialogs.hint_title"))}
      onClose={() => finish(spec.kind === "confirm" ? false : null)} className="dialog-modal" descriptionId={messageId} size="sm"
      icon={danger ? "warning" : spec.kind === "prompt" ? "edit" : spec.kind === "confirm" ? "help" : "info"} iconTone={danger ? "danger" : "default"} footer={
        <>
          {spec.kind !== "alert" && (
            <StudioButton ref={cancelRef} onClick={() => finish(spec.kind === "confirm" ? false : null)}>
              {cancelLabel}
            </StudioButton>
          )}
          <StudioButton ref={confirmRef} className={danger ? "modal-confirm-danger" : "primary"}
            onClick={() => finish(spec.kind === "confirm" ? true : spec.kind === "prompt" ? value : true)}>
            {confirmLabel}
          </StudioButton>
        </>
      }>
        <p id={messageId} className="modal-message">{spec.message}</p>
        {spec.kind === "prompt" && (
          <input
            ref={inputRef}
            className="modal-input"
            type={spec.inputType ?? "text"}
            autoComplete={spec.inputType === "password" ? "current-password" : undefined}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                finish(value);
              }
            }}
          />
        )}
    </Modal>
  );
}
