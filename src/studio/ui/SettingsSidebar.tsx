// SettingsSidebar: the shared collapsible right rail used by the
// document editor (Inhalt/Sprache/SEO/Navigation) and the asset
// download panel. One icon rail on the left edge of the sidebar;
// clicking a section icon opens that section (clicking the active
// one or the tune button at the bottom collapses the panel).
// Content differs per host — the shell (styles, toggle behaviour,
// aria wiring) is identical everywhere.
import { useState, type ReactNode } from "react";

import { Icon } from "./Icon";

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

  return (
    <div className="settings-sidebar-container">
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
        {footerButton}
        <button
          type="button"
          aria-label={open ? collapseLabel : expandLabel}
          aria-expanded={open}
          title={open ? collapseLabel : expandLabel}
          onClick={() => setOpenBoth(!open)}
        >
          <Icon name="tune" />
        </button>
      </div>
      <aside hidden={!open} className="settings-sidebar-panel" aria-label={label}>
        {sections.map((section) => (
          <section key={section.key} className="settings-sidebar-section" hidden={activeKey !== section.key}>
            {section.content}
          </section>
        ))}
      </aside>
    </div>
  );
}
