// SettingsSidebar: the shared collapsible right rail used by the
// document editor (Inhalt/Sprache/SEO/Navigation) and the asset
// download panel. One icon rail on the left edge of the sidebar:
// every section has its icon at the top, in the order of the host;
// clicking it opens that section, clicking the active one closes the
// panel. The arrow at the bottom only opens and closes the panel.
// The width is changed with the handle on the left edge and is the same
// for every sidebar (SidebarResizer).
// Content differs per host — the shell (styles, toggle behaviour,
// aria wiring) is identical everywhere.
import { useState, type ReactNode } from "react";

import { useT } from "../i18n";
import { Icon } from "./Icon";
import { SidebarResizer } from "./SidebarResizer";

interface SettingsSidebarSection {
  key: string;
  label: string;
  icon: string;
  content: ReactNode;
}

export interface SettingsSidebarProps {
  /** Rail aria-label (also the aside label). */
  label: string;
  sections: SettingsSidebarSection[];
  /** Extra rail button below the section icons (e.g. the editables eye). */
  extraButton?: ReactNode;
  defaultSection?: string;
  defaultOpen?: boolean;
  /** Controlled open state; when set, the parent owns it (uncontrolled otherwise). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Controlled active section key; opaque to the shell, the parent may ignore it. */
  activeSection?: string;
  onSectionChange?: (key: string) => void;
}

/**
 * One titled block inside a sidebar section (fields, switches, hints).
 * Hosts compose their sections from groups so every sidebar shares the
 * same rhythm: small group title, stacked fields, divider between groups.
 */
export function SidebarGroup({
  title,
  icon,
  aside,
  children,
}: {
  title?: string;
  icon?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="sidebar-group">
      {(title || aside) && (
        <div className="sidebar-group-title">
          {icon && <Icon name={icon} aria-hidden />}
          {title && <span>{title}</span>}
          {aside && <span className="sidebar-group-aside">{aside}</span>}
        </div>
      )}
      <div className="sidebar-group-body">{children}</div>
    </div>
  );
}

/** Label/value row inside a sidebar group (read-only facts). */
export function SidebarFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="sidebar-fact">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

export function SettingsSidebar({
  label,
  sections,
  extraButton,
  defaultSection,
  defaultOpen = true,
  open: controlledOpen,
  onOpenChange,
  activeSection,
  onSectionChange,
}: SettingsSidebarProps) {
  const t = useT();
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen ?? internalOpen;
  const [internalKey, setInternalKey] = useState<string>(defaultSection ?? sections[0]?.key ?? "");
  const activeKey = activeSection ?? internalKey;

  const setOpenBoth = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const selectSection = (key: string) => {
    setInternalKey(key);
    onSectionChange?.(key);
  };
  const toggleLabel = t(open ? "common.sidebar_collapse" : "common.sidebar_expand");

  return (
    <div className={`settings-sidebar-container${open ? "" : " is-collapsed"}`}>
      {open && <SidebarResizer />}
      <div className="settings-sidebar-rail" aria-label={label}>
        {sections.map((section) => (
          <button
            key={section.key}
            type="button"
            aria-label={section.label}
            title={section.label}
            aria-pressed={open && activeKey === section.key}
            aria-expanded={open && activeKey === section.key}
            onClick={() => {
              setOpenBoth(!open || activeKey !== section.key);
              selectSection(section.key);
            }}
          >
            <Icon name={section.icon} />
          </button>
        ))}
        {extraButton && <span className="settings-sidebar-divider" aria-hidden="true" />}
        {extraButton}
        <span className="settings-sidebar-spacer" aria-hidden="true" />
        <button
          type="button"
          aria-label={toggleLabel}
          aria-expanded={open}
          title={toggleLabel}
          onClick={() => setOpenBoth(!open)}
        >
          <Icon name={open ? "keyboard_tab" : "keyboard_tab_rtl"} />
        </button>
      </div>
      <aside hidden={!open} className="settings-sidebar-panel" aria-label={label}>
        {sections.map((section) => (
          <section key={section.key} className="settings-sidebar-section" hidden={activeKey !== section.key}>
            <header className="settings-sidebar-head">
              <Icon name={section.icon} aria-hidden />
              <h3>{section.label}</h3>
            </header>
            <div className="settings-sidebar-body">{section.content}</div>
          </section>
        ))}
      </aside>
    </div>
  );
}
