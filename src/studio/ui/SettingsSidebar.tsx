// SettingsSidebar: the shared collapsible right rail used by the
// document editor (Inhalt/Sprache/SEO/Navigation) and the asset
// download panel. One icon rail on the left edge of the sidebar;
// clicking a section icon opens that section (clicking the active
// one or the tune button at the bottom collapses the panel).
// The width is changed with the handle on the left edge and is the same
// for every sidebar (SidebarResizer).
// Content differs per host — the shell (styles, toggle behaviour,
// aria wiring) is identical everywhere.
import { useState, type ReactNode } from "react";

import { Icon } from "./Icon";
import { SidebarResizer } from "./SidebarResizer";

export interface SettingsSidebarSection {
  key: string;
  label: string;
  icon: string;
  content: ReactNode;
}

export interface SettingsSidebarProps {
  /** Rail aria-label (also the aside label). */
  label: string;
  sections: SettingsSidebarSection[];
  /** Extra rail button pinned above the toggle (e.g. the editables eye). */
  footerButton?: ReactNode;
  defaultSection?: string;
  defaultOpen?: boolean;
  /** Expand/collapse labels for the tune toggle (translated by the caller). */
  expandLabel: string;
  collapseLabel: string;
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
  footerButton,
  defaultSection,
  defaultOpen = true,
  expandLabel,
  collapseLabel,
  open: controlledOpen,
  onOpenChange,
  activeSection,
  onSectionChange,
}: SettingsSidebarProps) {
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
  // A section with the toggle's own icon ("tune") gets no second rail
  // button: the toggle opens that section and closes the sidebar, so
  // the rail never shows the same icon twice.
  const toggleSection = sections.find((section) => section.icon === "tune");
  const railSections = sections.filter((section) => section !== toggleSection);

  return (
    <div className={`settings-sidebar-container${open ? "" : " is-collapsed"}`}>
      {open && <SidebarResizer />}
      <div className="settings-sidebar-rail" aria-label={label}>
        {railSections.map((section) => (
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
        <span className="settings-sidebar-spacer" aria-hidden="true" />
        {footerButton}
        <button
          type="button"
          aria-label={open ? collapseLabel : toggleSection?.label ?? expandLabel}
          aria-expanded={open}
          aria-pressed={toggleSection ? open && activeKey === toggleSection.key : undefined}
          title={open ? collapseLabel : toggleSection?.label ?? expandLabel}
          onClick={() => {
            if (!open && toggleSection) selectSection(toggleSection.key);
            setOpenBoth(!open);
          }}
        >
          <Icon name="tune" />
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
