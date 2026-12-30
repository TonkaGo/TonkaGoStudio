import { useEffect, useLayoutEffect, useRef, useId, useState, type ReactNode } from "react";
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
  /**
   * A click beside the dialog closes it. Set it to false for dialogs with
   * input, so a slip of the mouse does not discard it. Escape, the close
   * button and Cancel still work.
   */
  dismissOnBackdrop?: boolean;
  blockDragEvents?: boolean;
  /**
   * Leave the studio navigation (rail + tree panel) uncovered and
   * usable: elements can be dragged from the trees into the dialog
   * (pickers). Optional per dialog; small screens cover everything.
   */
  keepSidebar?: boolean;
  /** Width: sm (confirmations), md (default), lg, xl (pickers, editors). */
  size?: "sm" | "md" | "lg" | "xl";
  /** Material symbol shown in a tinted chip before the title. */
  icon?: string;
  /** Tone of the icon chip (danger for destructive confirmations). */
  iconTone?: "default" | "danger";
  /** Short line below the title (context, element path, count). */
  subtitle?: ReactNode;
}

const focusableSelector = "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), iframe, [contenteditable='true'], [tabindex]:not([tabindex='-1'])";
const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function Modal({ title, onClose, children, footer, className = "", backdropClassName = "", descriptionId, closeDisabled = false, dismissOnBackdrop = true, blockDragEvents = false, keepSidebar = false, size = "md", icon, iconTone = "default", subtitle }: ModalProps) {
  const t = useT();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef(typeof document === "undefined" ? null : document.activeElement);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  // A click counts only if it started on the backdrop: selecting text in an
  // input may end there.
  const pressedBackdropRef = useRef(false);
  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;
  // keepSidebar: the backdrop starts where the workspace starts, so the
  // rail and the tree panel stay visible and draggable (follows the
  // panel when it is resized or collapsed).
  const [sidebarInset, setSidebarInset] = useState(0);
  useClientLayoutEffect(() => {
    if (!keepSidebar) return;
    // Stacked on another dialog, the lower backdrop covers the sidebar
    // anyway: then this one covers everything like a normal dialog.
    const stacked = Array.from(document.querySelectorAll("[data-studio-modal]")).some((dialog) => dialog !== dialogRef.current);
    if (stacked) return;
    const workspace = document.querySelector<HTMLElement>(".studio-workspace");
    if (!workspace) return;
    const measure = () => setSidebarInset(window.innerWidth > 900 ? Math.max(0, workspace.getBoundingClientRect().left) : 0);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(workspace);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [keepSidebar]);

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
      if (!isTop() || event.defaultPrevented || event.isComposing) return;
      // Allow an open control to consume Escape before closing its dialog.
      if (event.key === "Escape" && event.target instanceof Element &&
          event.target.closest("[data-studio-menu], .studio-select.is-open, .datetime-picker.is-open, .datetime-picker-popover")) return;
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
    <div className={`studio-modal-backdrop${keepSidebar && sidebarInset > 0 ? " studio-modal-backdrop-sidebar" : ""} ${backdropClassName}`}
      style={keepSidebar && sidebarInset > 0 ? { left: sidebarInset } : undefined}
      onMouseDown={(event) => { pressedBackdropRef.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedBackdropRef.current && dismissOnBackdrop && !closeDisabled) onClose();
      }} onDragOver={blockDragEvents ? (event) => event.stopPropagation() : undefined}
      onDrop={blockDragEvents ? (event) => event.stopPropagation() : undefined}>
      <div className={`studio-modal studio-modal-${size} ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
        tabIndex={-1} ref={dialogRef} data-studio-modal="">
        <header className="studio-modal-header">
          {icon && (
            <span className={`studio-modal-icon${iconTone === "danger" ? " is-danger" : ""}`} aria-hidden>
              <Icon name={icon} aria-hidden />
            </span>
          )}
          <div className="studio-modal-heading">
            <h2 id={titleId}>{title}</h2>
            {subtitle && <span className="studio-modal-subtitle">{subtitle}</span>}
          </div>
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
