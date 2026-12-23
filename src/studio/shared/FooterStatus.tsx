import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon";

export function FooterStatus({ label, status, complete, children, preview = false }: {
  label: string; status: string; complete: boolean; children: ReactNode; preview?: boolean;
}) {
  const [mode, setMode] = useState<"closed" | "hover" | "pinned">("closed");
  const open = mode !== "closed";
  const timer = useRef<number | undefined>(undefined);
  useLayoutEffect(() => () => window.clearTimeout(timer.current), []);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const button = trigger.current;
    const popup = panel.current;
    if (!open || !button || !popup) return;
    const topLayer = typeof popup.showPopover === "function";
    if (topLayer) {
      popup.setAttribute("popover", "manual");
      popup.showPopover();
    }
    const align = () => {
      const rect = button.getBoundingClientRect();
      const width = popup.offsetWidth;
      const left = Math.max(8, Math.min(rect.left + (rect.width - width) / 2, window.innerWidth - width - 8));
      popup.style.left = `${topLayer ? left : left - rect.left}px`;
      if (topLayer) popup.style.bottom = `${window.innerHeight - rect.top + 8}px`;
      popup.style.maxHeight = `${Math.max(0, rect.top - 16)}px`;
    };
    const dismiss = (event: PointerEvent) => {
      if (!button.parentElement?.contains(event.target as Node)) setMode("closed");
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(popup);
    window.addEventListener("resize", align);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      popup.hidePopover?.();
      observer.disconnect();
      window.removeEventListener("resize", align);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [open]);

  return (
    <div className="document-more-menu footer-status"
      onPointerEnter={event => {
        if (!preview || event.pointerType !== "mouse") return;
        window.clearTimeout(timer.current);
        setMode(current => current === "closed" ? "hover" : current);
      }}
      onPointerLeave={() => {
        if (preview) timer.current = window.setTimeout(() => setMode(current => current === "hover" ? "closed" : current), 180);
      }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMode("closed"); }}
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          setMode("closed");
          trigger.current?.focus();
        }
      }}>
      <button type="button" ref={trigger} className={complete ? "is-complete" : "is-incomplete"}
        title={preview ? undefined : label} aria-label={`${label}: ${status}`} aria-expanded={open} aria-controls={id}
        onClick={() => setMode(mode === "pinned" ? "closed" : "pinned")}>
        <Icon name={complete ? "check_circle" : "error"} aria-hidden />
      </button>
      <div hidden={!open} id={id} ref={panel} onPointerDown={() => setMode("pinned")} className="document-more-popover" role="region" aria-label={label} tabIndex={0}>
        <strong>{label}</strong>
        {children}
      </div>
    </div>
  );
}
