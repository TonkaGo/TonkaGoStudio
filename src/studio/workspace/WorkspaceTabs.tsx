// The multi-tab workspace: tab strip on top, the active tab's content
// below. Dirty tabs never close silently — the close button warns and
// keeps the tab open; a right-click menu closes tabs in bulk (clean
// tabs only) and offers an explicit discard.
import { t, useT } from "../i18n";
import { useEffect, useRef, useState } from "react";

import { AssetGridTab } from "../features/assets/AssetGridTab";
import { AssetTab } from "../features/assets/AssetTab";
import { AdminModuleLandingTab } from "./AdminModuleLandingTab";
import { ClassTab } from "../features/schema/ClassTab";
import { DocumentTab } from "../features/documents/DocumentTab";
import { DashboardTab } from "./DashboardTab";
import { LanguageTab } from "../features/administration/LanguageTab";
import { ObjectGridTab } from "../features/objects/ObjectGridTab";
import { ObjectTab } from "../features/objects/ObjectTab";
import { CronJobsTab, SettingsTab } from "../features/administration/SettingsTab";
import { ClassificationTab } from "../features/administration/ClassificationTab";
import { ThumbnailsTab } from "../features/thumbnails/ThumbnailsTab";
import { VideoThumbnailsTab } from "../features/thumbnails/VideoThumbnailsTab";
import { RecycleBinTab } from "../features/administration/RecycleBinTab";
import { RolesTab } from "../features/administration/RolesTab";
import { TagsTab } from "../features/administration/TagsTab";
import { PredefinedPropertiesTab } from "../features/administration/PredefinedPropertiesTab";
import { FieldCollectionsTab } from "../features/schema/FieldCollectionsTab";
import { SelectOptionsTab } from "../features/schema/SelectOptionsTab";
import { QuantityValuesTab } from "../features/schema/QuantityValuesTab";
import { EmailLogTab } from "../features/administration/EmailLogTab";
import { TranslationsTab } from "../features/translations/TranslationsTab";
import { UsersTab } from "../features/administration/UsersTab";
import { useTabsStore } from "./tabsStore";
import { useOpenTab } from "./tabRoutes";
import { useAuthStore } from "../auth/authStore";
import { TreeContextMenu, type MenuItem } from "../tree/SidebarSection";
import { uiAlert, uiConfirm } from "../ui/dialogs";
import { Icon } from "../ui/Icon";
import { PluginTab } from "./PluginTab";
import { ModuleTab } from "./ModuleTab";
import { ErrorBoundary } from "../ErrorBoundary";

// closeGuard blocks the close when the tab has unsaved changes: it
// warns and leaves the tab open so nothing can get lost.
async function closeGuard(title: string, dirty: boolean, key: string): Promise<void> {
  if (dirty) {
    await uiAlert(
      t("tabs.locked_unsaved_hint", { title: title }),
      { title: t("common.unsaved") },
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
    await uiAlert(t("tabs.close_bulk_alert", { names: names }), {
      title: t("tabs.close_bulk_title"),
    });
  }
}

export function WorkspaceTabs() {
  const t = useT();
  const tabs = useTabsStore((state) => state.tabs);
  const activeKey = useTabsStore((state) => state.activeKey);
  const openTab = useOpenTab();
  const reorderTab = useTabsStore((state) => state.reorderTab);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ key: string; after: boolean } | null>(null);
  // Restore the persisted tabs once after login (profile switch);
  // with the switch off the workspace starts fresh on every reload.
  const sessionUser = useAuthStore((state) => state.user);
  const sessionTabs = useAuthStore((state) => state.openTabs);
  const sessionActive = useAuthStore((state) => state.activeTab);
  const sessionPersist = useAuthStore((state) => state.persistTabs);
  const hydrated = useTabsStore((state) => state.hydrated);
  const restoreTabs = useTabsStore((state) => state.restoreTabs);
  const setPersistEnabled = useTabsStore((state) => state.setPersistEnabled);
  const markHydrated = useTabsStore((state) => state.markHydrated);
  useEffect(() => {
    if (!sessionUser || hydrated) return;
    setPersistEnabled(sessionPersist);
    if (sessionPersist) {
      restoreTabs(sessionTabs, sessionActive);
    } else {
      markHydrated();
    }
  }, [sessionUser, hydrated, sessionPersist, sessionTabs, sessionActive, restoreTabs, setPersistEnabled, markHydrated]);
  const [menu, setMenu] = useState<{ x: number; y: number; key: string } | null>(null);
  const tabstripRef = useRef<HTMLDivElement>(null);

  const active = tabs.find((tab) => tab.key === activeKey);

  // ReferenceCMS-style strip scrolling: the scrollbar is hidden; the
  // vertical mouse wheel scrolls the strip sideways when it
  // overflows. A native non-passive listener is required - React's
  // delegated wheel handler is passive in Chrome, where
  // preventDefault would silently no-op and the page scrolls instead.
  useEffect(() => {
    const el = tabstripRef.current;
    if (!el) return;
    const onWheel = (event: globalThis.WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      event.preventDefault();
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      el.scrollLeft += delta;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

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
      { label: t("tabs.close"), action: () => void closeGuard(titles.get(key) ?? "", dirty, key) },
      { label: t("tabs.close_others"), action: () => void closeBulk(titles, others) },
      {
        label: t("tabs.close_unchanged"),
        action: () => void closeBulk(titles, tabs.filter((tab) => !tab.dirty).map((tab) => tab.key)),
      },
      { label: t("tabs.close_all"), action: () => void closeBulk(titles, tabs.map((tab) => tab.key)) },
    ];
    if (dirty) {
      items.push({
        label: t("tabs.discard_close"),
        danger: true,
        action: () => {
          void uiConfirm(t("tabs.discard_close_confirm", { key: titles.get(key) ?? "" }), {
            title: t("common.discard_title"),
            confirmLabel: t("common.discard"),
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
      }${active?.kind === "plugin" || active?.kind === "module" ? " workspace-plugin" : ""
      }`}
    >
      <div className="tabstrip" role="tablist" ref={tabstripRef}>
        {tabs.map((tab) => (
          <div
            key={tab.key}
            role="tab"
            aria-selected={tab.key === activeKey}
            draggable
            className={`tab ${tab.key === activeKey ? "tab-active" : ""}${dropTarget?.key === tab.key ? (dropTarget.after ? " tab-drop-after" : " tab-drop-before") : ""}`}
            onClick={() => openTab({ kind: tab.kind, ref: tab.ref, title: tab.title })}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu({ x: event.clientX, y: event.clientY, key: tab.key });
            }}
            onDragStart={(event) => {
              setDragKey(tab.key);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", tab.key);
            }}
            onDragOver={(event) => {
              if (!dragKey || dragKey === tab.key) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              const rect = event.currentTarget.getBoundingClientRect();
              setDropTarget({ key: tab.key, after: event.clientX > rect.left + rect.width / 2 });
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragKey && dragKey !== tab.key) {
                reorderTab(dragKey, tab.key, dropTarget?.key === tab.key ? dropTarget.after : false);
              }
              setDragKey(null);
              setDropTarget(null);
            }}
            onDragEnd={() => {
              setDragKey(null);
              setDropTarget(null);
            }}
          >
            <span className="tab-title">{tab.kind === "dashboard" ? t("tabs.dashboard") : tab.title}</span>
            {tab.dirty && (
              <span className="tab-dirty" title={t("common.unsaved")}>
                ●
              </span>
            )}
            <button
              type="button"
              className="tab-close"
              aria-label={t("tabs.close_tab", { title: tab.title })}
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
        }${active?.kind === "plugin" || active?.kind === "module" ? " tab-content-plugin" : ""
        }`}
      >
        {active?.kind === "dashboard" && <DashboardTab />}
        {active?.kind === "class-list" && (
          <AdminModuleLandingTab
            title={t("classes.list_title")}
            description={t("classes.description")}
          />
        )}
        {active?.kind === "class" && <ClassTab key={active.key} classId={Number(active.ref)} />}
        {active?.kind === "language-list" && (
          <AdminModuleLandingTab
            title={t("languages.title")}
            description={t("languages.description")}
          />
        )}
        {active?.kind === "object" && <ObjectTab objectId={Number(active.ref)} />}
        {active?.kind === "language" && <LanguageTab code={String(active.ref)} />}
        {active?.kind === "users" && <UsersTab />}
        {active?.kind === "roles" && <RolesTab />}
        {active?.kind === "tags" && <TagsTab />}
        {active?.kind === "predefined-properties" && <PredefinedPropertiesTab />}
        {active?.kind === "fieldcollections" && <FieldCollectionsTab collectionKey={String(active.ref)} />}
        {active?.kind === "selectoptions" && <SelectOptionsTab listKey={String(active.ref)} />}
        {active?.kind === "quantityvalues" && <QuantityValuesTab />}
        {active?.kind === "emails" && <EmailLogTab />}
        {active?.kind === "settings" && <SettingsTab />}
        {active?.kind === "cronjobs" && <CronJobsTab />}
        {active?.kind === "classifications" && <ClassificationTab />}
        {active?.kind === "translations" && <TranslationsTab />}
        {active?.kind === "thumbnails" && <ThumbnailsTab configRef={active.ref} />}
        {active?.kind === "video-thumbnails" && <VideoThumbnailsTab configRef={active.ref} />}
        {active?.kind === "recyclebin" && <RecycleBinTab />}
        {active?.kind === "asset" && <AssetTab assetId={Number(active.ref)} />}
        {active?.kind === "asset-grid" && <AssetGridTab />}
        {active?.kind === "object-grid" && <ObjectGridTab />}
        {tabs.filter((tab) => tab.kind === "document").map((tab) => (
          <div key={tab.key} className="document-tab-container" hidden={active?.key !== tab.key}>
            <ErrorBoundary key={tab.key}>
              <DocumentTab documentId={Number(tab.ref)} />
            </ErrorBoundary>
          </div>
        ))}
        {active?.kind === "plugin" && <PluginTab route={String(active.ref)} />}
        {active?.kind === "module" && <ModuleTab moduleRef={String(active.ref)} />}
        {active?.dirty && active.kind !== "dashboard" && active.kind !== "class" && active.kind !== "document" && active.kind !== "object" && active.kind !== "asset" && active.kind !== "fieldcollections" && (
          <p className="dirty-hint">{t("tabs.unsaved_hint")}</p>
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
