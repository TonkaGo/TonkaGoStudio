// Sidebar section and shared tree context menu.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { useTabsStore, type TabKind } from "../workspace/tabsStore";
import { useMenuNavigation } from "../ui/useMenuNavigation";
import { Icon } from "../ui/Icon";

export function SidebarSection({
  title,
  dirty = false,
  children,
  actions,
}: {
  // Empty title (and no actions) renders no heading row at all, so
  // the tree docks at the top of the panel without the pushed-down
  // gap the heading row would take.
  title?: string;
  // Marks the section with a "*" while a tab that belongs to it has
  // unsaved changes.
  dirty?: boolean;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const showHead = (title !== undefined && title !== "") || actions !== undefined;
  return (
    <div className="sidebar-section">
      {showHead && (
        <div className="sidebar-section-head">
          <h2 className="sidebar-section-title">
            {title}
            {dirty ? " *" : ""}
          </h2>
          {actions}
        </div>
      )}
      <div className="sidebar-section-body">{children}</div>
    </div>
  );
}

// Context menu rendered near the right-click position; items come from
// the caller depending on the node type.
export interface MenuItem {
  label: string;
  action?: () => void;
  danger?: boolean;
  // icon renders a leading Material Symbol by name, or the given element.
  icon?: ReactNode;
  // disabled greys the row out; the click is ignored like a real
  // disabled button, but the row stays in the menu so the user sees
  // why (e.g. Paste without a clipboard entry).
  disabled?: boolean;
  // separator renders a hairline between menu groups.
  separator?: boolean;
  // children render a hover submenu (e.g. class list for "Objekt
  // anlegen"); the parent item itself is inert.
  children?: MenuItem[];
  // heading renders a non-interactive group title inside a submenu.
  heading?: boolean;
}

export function TreeContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: y, left: x });

  // Keep the fixed menu inside the viewport: shift it left/up when it
  // would overflow the window edge.
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) {
      return;
    }
    const rect = menu.getBoundingClientRect();
    let top = y;
    let left = x;
    if (x + rect.width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - rect.width - 8);
    }
    if (y + rect.height > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - rect.height - 8);
    }
    setPosition({ top, left });
  }, [x, y, items]);

  useMenuNavigation(ref, true, onClose);

  return (
    <div ref={ref} className="tree-context-menu" role="menu" style={{ top: position.top, left: position.left }}>
      {items.map((item, index) =>
        item.separator ? (
          <div key={`sep-${index}`} className="menu-separator" aria-hidden="true" />
        ) : (
          <MenuRow key={`${item.label}-${index}`} item={item} onClose={onClose} />
        ),
      )}
    </div>
  );
}

// A submenu opens on hover, click or keyboard activation.
function MenuRow({ item, onClose }: { item: MenuItem; onClose: () => void }) {
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const [flip, setFlip] = useState(false);

  // Open the submenu to the left when the right edge is too close, and
  // lift it up when it would run past the bottom of the window.
  useLayoutEffect(() => {
    if (!submenuOpen) {
      return;
    }
    const host = hostRef.current;
    if (!host) {
      return;
    }
    const rect = host.getBoundingClientRect();
    setFlip(window.innerWidth - rect.right < 200);
    const sub = host.querySelector<HTMLElement>(".menu-submenu");
    if (sub) {
      const subRect = sub.getBoundingClientRect();
      const maxBottom = window.innerHeight - 8;
      if (subRect.bottom > maxBottom) {
        const delta = Math.max(maxBottom - subRect.bottom, 8 - subRect.top);
        sub.style.top = `${sub.offsetTop + delta}px`;
      }
    }
  }, [submenuOpen]);
  if (item.heading) {
    return <div className="menu-heading">{item.label}</div>;
  }
  if (item.children && item.children.length > 0) {
    const containsNestedMenu = item.children.some((child) => child.children && child.children.length > 0);
    return (
      <div
        ref={hostRef}
        className={`menu-submenu-host${submenuOpen ? " is-open" : ""}${flip ? " submenu-flip" : ""}`}
        onMouseEnter={() => !item.disabled && setSubmenuOpen(true)}
        onMouseLeave={event => {
          if (!event.currentTarget.querySelector(".menu-submenu")?.contains(document.activeElement)) setSubmenuOpen(false);
        }}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setSubmenuOpen(false);
        }}
      >
        <button
          type="button"
          className="menu-submenu-trigger"
          role="menuitem"
          aria-haspopup="menu"
          onClick={event => setSubmenuOpen(event.detail > 0 || !submenuOpen)}
          aria-expanded={submenuOpen}
          disabled={item.disabled}
        >
          <span className="menu-item-icon">{typeof item.icon === "string" ? <Icon name={item.icon} aria-hidden /> : item.icon}</span>
          <span className="menu-item-label">{item.label}</span>
          <Icon name="chevron_right" aria-hidden />
        </button>
        <div role="menu" aria-label={item.label} className={`menu-submenu${containsNestedMenu ? " menu-submenu-parent" : ""}`}>
          {item.children.map((child, index) =>
            child.separator ? (
              <div key={`sep-${index}`} className="menu-separator" aria-hidden="true" />
            ) : (
              <MenuRow key={`${child.label}-${index}`} item={child} onClose={onClose} />
            ),
          )}
        </div>
      </div>
    );
  }
  return (
    <button
      type="button"
      role="menuitem"
      className={item.danger ? "danger" : ""}
      disabled={item.disabled}
      onClick={() => {
        if (item.action) {
          item.action();
        }
        onClose();
      }}
    >
      <span className="menu-item-icon">{typeof item.icon === "string" ? <Icon name={item.icon} aria-hidden /> : item.icon}</span>
      <span className="menu-item-label">{item.label}</span>
    </button>
  );
}

// Refresh hook: tree components subscribe to a global event so saves and
// creations can trigger a reload without prop drilling.
export function useTreeRefresh(callback: () => void) {
  useEffect(() => {
    const handler = () => callback();
    window.addEventListener("tonkago:tree-changed", handler);
    return () => window.removeEventListener("tonkago:tree-changed", handler);
  }, [callback]);
}

// An open tree node reloads its children when it opens and after every tree
// change; the tree itself reloads only the root list.
export function useChildRefresh(expanded: boolean, loadChildren: () => void) {
  const refresh = useCallback(() => {
    if (expanded) loadChildren();
  }, [expanded, loadChildren]);
  useEffect(refresh, [refresh]);
  useTreeRefresh(refresh);
}

// notifyTreeChanged tells all trees to reload.
export function notifyTreeChanged() {
  window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
}

// useTabsStore re-export for callers of the context menu actions.

// useSectionDirty reports whether any open tab of the given kinds has
// unsaved changes (the section title shows a "*" for that).
export function useSectionDirty(kinds: TabKind[]): boolean {
  return useTabsStore((state) => state.tabs.some((tab) => kinds.includes(tab.kind) && tab.dirty));
}
