// FooterMoreMenu: the shared flat "Mehr" popover used by the
// editor footers (assets, classes, ...). Same look and behavior
// everywhere: the trigger sits in the footer, the popover opens
// upward above it, outside-click and Escape close it, and picking
// an item closes the menu before running the action. Styling
// comes from _action-footer.scss (.document-more-* classes) —
// the document editor's cascade menu (DocumentMoreMenu) is the
// bespoke variant for nested submenus and stays separate.
import { useEffect, useRef, useState } from "react";

import { Icon } from "./Icon";

export interface FooterMoreMenuItem {
  label: string;
  icon?: string;
  onClick: () => void;
  disabled?: boolean;
}

export function FooterMoreMenu({
  label,
  items,
  disabled,
}: {
  label: string;
  items: FooterMoreMenuItem[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const run = (item: FooterMoreMenuItem) => () => {
    setOpen(false);
    item.onClick();
  };

  return (
    <div ref={rootRef} className="document-more-menu document-more-root">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        {label} <Icon name={open ? "expand_less" : "expand_more"} aria-hidden />
      </button>

      {open && (
        <div className="document-more-popover" role="menu">
          {items.map((item, index) => (
            <button
              key={index}
              type="button"
              className="document-more-item"
              disabled={item.disabled}
              onClick={run(item)}
            >
              {item.icon && <Icon name={item.icon} aria-hidden />} {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
