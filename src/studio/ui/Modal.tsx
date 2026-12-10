import { useEffect, useLayoutEffect, useRef, useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n";
import { Icon } from "./Icon";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  backdropClassName?: string;
  descriptionId?: string;
  closeDisabled?: boolean;
  dismissOnBackdrop?: boolean;
  blockDragEvents?: boolean;
}

const focusableSelector = "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), iframe, [contenteditable='true'], [tabindex]:not([tabindex='-1'])";
const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function Modal({ title, onClose, children, footer, className = "", backdropClassName = "", descriptionId, closeDisabled = false, dismissOnBackdrop = true, blockDragEvents = false }: ModalProps) {
  const t = useT();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef(typeof document === "undefined" ? null : document.activeElement);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;

  useClientLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const isTop = () => {
      const dialogs = document.querySelectorAll("[data-studio-modal]");
      return dialogs[dialogs.length - 1] === dialog;
    };
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
      .filter((element) => element.getClientRects().length > 0);
    if (isTop() && !dialog.contains(document.activeElement)) {
      (dialog.querySelector<HTMLElement>("[data-modal-autofocus], [autofocus]") ?? focusable()[0] ?? dialog).focus();
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!isTop()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!closeDisabledRef.current) onCloseRef.current();
      } else if (event.key === "Tab") {
        const elements = focusable();
        const first = elements[0] ?? dialog;
        const last = elements[elements.length - 1] ?? dialog;
        if (!dialog.contains(document.activeElement) || (event.shiftKey && document.activeElement === first)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      const previousFocus = previousFocusRef.current;
      if (isTop() && previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  const content = (
    <div className={`studio-modal-backdrop ${backdropClassName}`} onClick={(event) => {
      if (event.target === event.currentTarget && dismissOnBackdrop && !closeDisabled) onClose();
    }} onDragOver={blockDragEvents ? (event) => event.stopPropagation() : undefined}
      onDrop={blockDragEvents ? (event) => event.stopPropagation() : undefined}>
      <div className={`studio-modal ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
        tabIndex={-1} ref={dialogRef} data-studio-modal="">
        <header className="studio-modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="studio-modal-close" aria-label={t("common.close")} disabled={closeDisabled} onClick={onClose}>
            <Icon name="close" aria-hidden />
          </button>
        </header>
        <div className="studio-modal-body">{children}</div>
        {footer && <footer className="studio-modal-footer">{footer}</footer>}
      </div>
    </div>
  );
  return typeof document === "undefined" ? content : createPortal(content, document.body);
}
