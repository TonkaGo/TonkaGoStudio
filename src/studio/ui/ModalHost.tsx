// ModalHost renders the dialogs queued by uiAlert/uiConfirm/uiPrompt
// (dialogs.ts) one after another; mounted once at the app root.
import { useEffect, useId, useRef, useState } from "react";

import { useT } from "../i18n";
import { StudioButton } from "./StudioButton";
import { StudioSelect } from "./StudioSelect";
import { StudioInput } from "./StudioFormElements";
import { useDialogStore, type DialogSpec } from "./dialogs";
import { ElementSelector } from "./ElementSelector";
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
  const messageId = useId();

  const finish = (result: string | boolean | null) => {
    spec.resolve(result);
    useDialogStore.setState((state) => ({ queue: state.queue.filter((entry) => entry.id !== spec.id) }));
  };

  useEffect(() => {
    inputRef.current?.select();
  }, []);

  const cancel = () => finish(spec.kind === "confirm" ? false : null);
  const confirmLabel = spec.confirmLabel ?? t("common.ok");
  const cancelLabel = spec.cancelLabel ?? t("common.cancel");
  if (spec.kind === "document") {
    return <ElementSelector open kinds={["document"]} title={spec.title} closeOnPick={false}
      filters={{ types: { document: [spec.documentType ?? "document"] } }}
      onPick={(_, id) => finish(String(id))} onClose={cancel} />;
  }
  const danger = spec.danger ?? false;

  return (
    <Modal title={spec.title || (spec.kind === "confirm" ? t("dialogs.confirm_title") : spec.kind === "prompt" ? t("dialogs.prompt_title") : t("dialogs.hint_title"))}
      onClose={cancel} dismissOnBackdrop={spec.kind !== "prompt"} className="dialog-modal" descriptionId={messageId} size="sm"
      icon={danger ? "warning" : spec.kind === "prompt" ? "edit" : spec.kind === "confirm" ? "help" : "info"} iconTone={danger ? "danger" : "default"} footer={
        <>
          {spec.kind !== "alert" && (
            <StudioButton data-modal-autofocus={spec.kind === "confirm" || undefined} onClick={cancel}>
              {cancelLabel}
            </StudioButton>
          )}
          <StudioButton data-modal-autofocus={spec.kind === "alert" || undefined} variant={danger ? "danger-solid" : "primary"}
            onClick={() => finish(spec.kind === "prompt" ? value : true)}>
            {confirmLabel}
          </StudioButton>
        </>
      }>
        {spec.progress && (
          <div role="status">
            <progress max={spec.progress.total || 1} value={spec.progress.total ? spec.progress.done : undefined} />
            {spec.progress.total > 0 && <span> {spec.progress.done + 1} / {spec.progress.total}</span>}
          </div>
        )}
        <p id={messageId} aria-live="polite" className="modal-message">{spec.message}</p>
        {spec.kind === "prompt" && spec.options && (
          <StudioSelect options={spec.options} value={value} onChange={setValue} />
        )}
        {spec.kind === "prompt" && !spec.options && (
          <StudioInput
            data-modal-autofocus
            aria-labelledby={messageId}
            ref={inputRef}
            className="modal-input"
            type={spec.inputType ?? "text"}
            autoComplete={spec.inputType === "password" ? "current-password" : undefined}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                finish(value);
              }
            }}
          />
        )}
    </Modal>
  );
}
