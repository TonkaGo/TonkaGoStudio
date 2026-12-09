// The multi-tab workspace: tab strip on top, the active tab's content
// below. Dirty tabs never close silently — the close button warns and
// keeps the tab open; a right-click menu closes tabs in bulk (clean
// tabs only) and offers an explicit discard.
import { useEffect, useState } from "react";

import { AssetGridTab } from "../features/assets/AssetGridTab";
import { AssetTab } from "../features/assets/AssetTab";
import { AdminModuleLandingTab } from "./AdminModuleLandingTab";
import { ClassTab } from "../features/schema/ClassTab";
import { DocumentTab } from "../features/documents/DocumentTab";
import { DashboardTab } from "./DashboardTab";
import { LanguageTab } from "../features/administration/LanguageTab";
import { ObjectGridTab } from "../features/objects/ObjectGridTab";
import { ObjectTab } from "../features/objects/ObjectTab";
import { SettingsTab } from "../features/administration/SettingsTab";
import { ThumbnailsTab } from "../features/thumbnails/ThumbnailsTab";
import { RecycleBinTab } from "../features/administration/RecycleBinTab";
import { RolesTab } from "../features/administration/RolesTab";
import { TagsTab } from "../features/administration/TagsTab";
import { PredefinedPropertiesTab } from "../features/administration/PredefinedPropertiesTab";
import { FieldCollectionsTab } from "../features/schema/FieldCollectionsTab";
import { EmailLogTab } from "../features/administration/EmailLogTab";
import { TranslationsTab } from "../features/translations/TranslationsTab";
import { UsersTab } from "../features/administration/UsersTab";
import { useTabsStore } from "./tabsStore";
import { TreeContextMenu, type MenuItem } from "../tree/SidebarSection";
import { uiAlert, uiConfirm } from "../ui/dialogs";
import { Icon } from "../ui/Icon";
import { PluginTab } from "./PluginTab";
import { ModuleTab } from "./ModuleTab";

// closeGuard blocks the close when the tab has unsaved changes: it
// warns and leaves the tab open so nothing can get lost.
async function closeGuard(title: string, dirty: boolean, key: string): Promise<void> {
  if (dirty) {
    await uiAlert(
      `„${title}“ hat ungespeicherte Änderungen – erst speichern. Über das Rechtsklick-Menü kann die Bearbeitung verworfen werden.`,
      { title: "Ungespeicherte Änderungen" },
    );
    return;
  }
  useTabsStore.getState().forceClose(key);
}

// closeBulk closes the given clean tabs and reports the dirty ones that
// stay open.
async function closeBulk(titles: Map<string, string>, keys: string[]): Promise<void> {
  const remaining = useTabsStore.getState().closeTabs(keys);
  if (remaining.length > 0) {
    const names = remaining.map((key) => `„${titles.get(key) ?? key}“`).join(", ");
    await uiAlert(`Nicht geschlossen (ungespeicherte Änderungen): ${names}`, {
      title: "Tabs nicht geschlossen",
    });
  }
}

export function WorkspaceTabs() {
  const tabs = useTabsStore((state) => state.tabs);
  const activeKey = useTabsStore((state) => state.activeKey);
  const setActive = useTabsStore((state) => state.setActive);
  const [menu, setMenu] = useState<{ x: number; y: number; key: string } | null>(null);

  const active = tabs.find((tab) => tab.key === activeKey);

  useEffect(() => {
    if (!tabs.some((tab) => tab.dirty)) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [tabs]);

  const menuItems = (key: string): MenuItem[] => {
    const others = tabs.filter((tab) => tab.key !== key).map((tab) => tab.key);
    const titles = new Map(tabs.map((tab) => [tab.key, tab.title]));
    const dirty = tabs.find((tab) => tab.key === key)?.dirty ?? false;
    const items: MenuItem[] = [
      { label: "Tab schließen", action: () => void closeGuard(titles.get(key) ?? "", dirty, key) },
      { label: "Andere Tabs schließen", action: () => void closeBulk(titles, others) },
      {
        label: "Unveränderte schließen",
        action: () => void closeBulk(titles, tabs.filter((tab) => !tab.dirty).map((tab) => tab.key)),
      },
      { label: "Alle schließen", action: () => void closeBulk(titles, tabs.map((tab) => tab.key)) },
    ];
    if (dirty) {
      items.push({
        label: "Änderungen verwerfen und schließen",
        danger: true,
        action: () => {
          void uiConfirm(`„${titles.get(key)}“ hat ungespeicherte Änderungen. Verwerfen und schließen?`, {
            title: "Änderungen verwerfen",
            confirmLabel: "Verwerfen",
            danger: true,
          }).then((confirmed) => {
            if (confirmed) {
              useTabsStore.getState().forceClose(key);
            }
          });
        },
      });
    }
    return items;
  };

  return (
    <div
      className={`workspace${
        active?.kind === "document" ? " workspace-document" : ""
      }${active?.kind === "object" ? " workspace-object" : ""}${
        active?.kind === "class" || active?.kind === "fieldcollections" ? " workspace-class" : ""
      }${active?.kind === "asset" ? " workspace-asset" : ""
      }${active?.kind === "plugin" ? " workspace-plugin" : ""
      }`}
    >
      <div className="tabstrip" role="tablist">
        {tabs.map((tab) => (
          <div
            key={tab.key}
            role="tab"
            aria-selected={tab.key === activeKey}
            className={`tab ${tab.key === activeKey ? "tab-active" : ""}`}
            onClick={() => setActive(tab.key)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu({ x: event.clientX, y: event.clientY, key: tab.key });
            }}
          >
            <span className="tab-title">{tab.title}</span>
            {tab.dirty && (
              <span className="tab-dirty" title="Ungespeicherte Änderungen">
                ●
              </span>
            )}
            <button
              type="button"
              className="tab-close"
              aria-label={`${tab.title} schließen`}
              onClick={(event) => {
                event.stopPropagation();
                void closeGuard(tab.title, tab.dirty, tab.key);
              }}
            >
              <Icon name="close" aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <div
        className={`tab-content${
          active?.kind === "document" ? " tab-content-document" : ""
        }${active?.kind === "object" ? " tab-content-object" : ""}${
          active?.kind === "class" || active?.kind === "fieldcollections" ? " tab-content-class" : ""
        }${active?.kind === "asset" ? " tab-content-asset" : ""
        }${active?.kind === "plugin" ? " tab-content-plugin" : ""
        }`}
      >
        {active?.kind === "dashboard" && <DashboardTab />}
        {active?.kind === "class-list" && (
          <AdminModuleLandingTab
            title="Klassen"
            description="Klassen definieren die Felder und Struktur der Objekte."
          />
        )}
        {active?.kind === "class" && <ClassTab key={active.key} classId={Number(active.ref)} />}
        {active?.kind === "language-list" && (
          <AdminModuleLandingTab
            title="Sprachen"
            description="Verwalte die im Studio verfügbaren Sprachen und ihre Standards."
          />
        )}
        {active?.kind === "object" && <ObjectTab objectId={Number(active.ref)} />}
        {active?.kind === "language" && <LanguageTab code={String(active.ref)} />}
        {active?.kind === "users" && <UsersTab />}
        {active?.kind === "roles" && <RolesTab />}
        {active?.kind === "tags" && <TagsTab />}
        {active?.kind === "predefined-properties" && <PredefinedPropertiesTab />}
        {active?.kind === "fieldcollections" && <FieldCollectionsTab collectionKey={String(active.ref)} />}
        {active?.kind === "emails" && <EmailLogTab />}
        {active?.kind === "settings" && <SettingsTab />}
        {active?.kind === "translations" && <TranslationsTab />}
        {active?.kind === "thumbnails" && <ThumbnailsTab configRef={active.ref} />}
        {active?.kind === "recyclebin" && <RecycleBinTab />}
        {active?.kind === "asset" && <AssetTab assetId={Number(active.ref)} />}
        {active?.kind === "asset-grid" && <AssetGridTab />}
        {active?.kind === "object-grid" && <ObjectGridTab />}
        {tabs.filter((tab) => tab.kind === "document").map((tab) => (
          <div key={tab.key} className="document-tab-container" hidden={active?.key !== tab.key}>
            <DocumentTab documentId={Number(tab.ref)} />
          </div>
        ))}
        {active?.kind === "plugin" && <PluginTab route={String(active.ref)} />}
        {active?.kind === "module" && <ModuleTab moduleRef={String(active.ref)} />}
        {active?.dirty && active.kind !== "dashboard" && active.kind !== "class" && active.kind !== "document" && active.kind !== "object" && active.kind !== "asset" && active.kind !== "fieldcollections" && (
          <p className="dirty-hint">Ungespeicherte Änderungen – erst speichern.</p>
        )}
      </div>
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems(menu.key)}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
