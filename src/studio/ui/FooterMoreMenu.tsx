import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { useMenuNavigation } from "./useMenuNavigation";
import { positionSubmenu } from "./positionSubmenu";

export interface FooterMoreMenuItem {
  label: string;
  icon?: string;
  leading?: ReactNode;
  code?: string;
  title?: string;
  onClick?: () => void;
  disabled?: boolean;
  children?: FooterMoreMenuItem[];
}

interface MenuProps {
  label: string;
  items: FooterMoreMenuItem[];
  disabled?: boolean;
  onOpen?: () => void;
}

// The browser top layer avoids clipping in scrollable panels. The submenu
// stays next to its trigger in the DOM for keyboard and outside-click handling.
export function MenuLevel({ items, close, nested = false }: Pick<MenuProps, "items"> & { close: () => void; nested?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => window.clearTimeout(timer.current);

  useLayoutEffect(() => {
    const menu = panel.current;
    const trigger = menu?.previousElementSibling;
    if (!nested || !menu || !(trigger instanceof HTMLElement)) return cancel;
    if (typeof menu.showPopover === "function") {
      menu.setAttribute("popover", "manual");
      menu.showPopover();
    }
    const align = () => {
      const rect = trigger.getBoundingClientRect();
      const { left, top, flipped } = positionSubmenu(rect, menu.offsetWidth, menu.offsetHeight, window.innerWidth, window.innerHeight);
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      menu.classList.toggle("is-flipped", flipped);
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(menu);
    window.addEventListener("resize", align);
    window.addEventListener("scroll", align, true);
    return () => {
      cancel();
      observer.disconnect();
      window.removeEventListener("resize", align);
      window.removeEventListener("scroll", align, true);
      menu.hidePopover?.();
    };
  }, [nested]);

  return (
    <div ref={panel} className={nested ? "document-more-panel" : "document-more-popover"} role="menu"
      onMouseEnter={cancel}
      onMouseLeave={() => { cancel(); timer.current = window.setTimeout(() => setActive(null), 400); }}>
      {items.map((item, index) => {
        const group = !!item.children;
        const disabled = item.disabled || (group && !item.children?.length);
        const expanded = group && !disabled && active === index;
        return (
          <div key={index} className={`document-more-item-host${expanded ? " is-open" : ""}`}
            onMouseEnter={() => { cancel(); setActive(group && !disabled ? index : null); }}>
            <button type="button" className="document-more-item" role="menuitem"
              title={item.title ?? item.label} disabled={disabled}
              aria-haspopup={group ? "menu" : undefined} aria-expanded={group ? expanded : undefined}
              onClick={(event) => {
                if (group) {
                  cancel();
                  setActive(expanded && event.detail === 0 ? null : index);
                  return;
                }
                close();
                item.onClick?.();
              }}>
              {item.leading ?? (item.icon && <Icon name={item.icon} aria-hidden />)}
              <span className="document-more-member-label">{item.label}</span>
              {item.code && <span className="document-more-member-code">[{item.code}]</span>}
              {group && <Icon name="chevron_right" aria-hidden />}
            </button>
            {expanded && item.children && <MenuLevel items={item.children} nested close={close} />}
          </div>
        );
      })}
    </div>
  );
}

export function FooterMoreMenu({ label, items, disabled, onOpen }: MenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useMenuNavigation(root, open, close);

  return (
    <div ref={root} className="document-more-menu document-more-root">
      <button type="button" aria-haspopup="menu" aria-expanded={open} disabled={disabled}
        onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>
        {label} <Icon name={open ? "expand_less" : "expand_more"} aria-hidden />
      </button>
      {open && <MenuLevel items={items} close={close} />}
    </div>
  );
}
