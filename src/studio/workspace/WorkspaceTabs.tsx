// The multi-tab workspace: tab strip on top, the active tab's content
// below. Dirty tabs never close silently — the close button warns and
// keeps the tab open; a right-click menu closes tabs in bulk (clean
// tabs only) and offers an explicit discard.
import { t, useT } from "../i18n";
import { useEffect, useState } from "react";

import { AssetGridTab } from "../features/assets/AssetGridTab";
import { AssetTab } from "../features/assets/AssetTab";
import { ClassListPage } from "../features/schema/ClassListPage";
import { DocumentTab } from "../features/documents/DocumentTab";
import { DashboardTab } from "./DashboardTab";
import { LanguagesPage } from "../features/administration/LanguagesPage";
import { ObjectGridTab } from "../features/objects/ObjectGridTab";
import { ObjectTab } from "../features/objects/ObjectTab";
import { CronJobsTab, SettingsTab } from "../features/administration/SettingsTab";
import { ThumbnailsTab } from "../features/thumbnails/ThumbnailsTab";
import { VideoThumbnailsTab } from "../features/thumbnails/VideoThumbnailsTab";
import { RecycleBinTab } from "../features/administration/RecycleBinTab";
import { RedirectsPage } from "../features/administration/RedirectsPage";
import { RoutesPage } from "../features/administration/RoutesPage";
import { WebsiteSettingsPage } from "../features/administration/WebsiteSettingsPage";
import { RobotsPage } from "../features/seo/RobotsPage";
import { RolesPage } from "../features/administration/RolesPage";
import { TagsTab } from "../features/administration/TagsTab";
import { PredefinedPropertiesTab } from "../features/administration/PredefinedPropertiesTab";
import { FieldCollectionsPage } from "../features/schema/FieldCollectionsPage";
import { SelectOptionsPage } from "../features/schema/SelectOptionsPage";
import { QuantityValuesPage } from "../features/schema/QuantityValuesPage";
import { EmailLogTab } from "../features/administration/EmailLogTab";
import { EventLogTab } from "../features/administration/EventLogTab";
import { NotesOverviewTab } from "../features/administration/NotesOverviewTab";
import { TranslationsTab } from "../features/translations/TranslationsTab";
import { ProfilePage } from "../features/profile/ProfilePage";
import { UsersPage } from "../features/administration/UsersPage";
import { useTabsStore } from "./tabsStore";
import { TabStrip } from "../ui/TabStrip";
import { Icon } from "../ui/Icon";
import { ADMIN_RAIL_SPECS } from "../PluginRail";
import { useOpenTab } from "./tabRoutes";
import { useAuthStore } from "../auth/authStore";
import { TreeContextMenu, type MenuItem } from "../tree/SidebarSection";
import { uiAlert, uiConfirm } from "../ui/dialogs";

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

  const tabIcon = (kind: string) => {
    const spec = ADMIN_RAIL_SPECS.find((candidate) => candidate.kind === kind);
    const fallback = kind === "dashboard" ? "home" : kind === "document" ? "description" : kind === "asset" ? "image" : kind === "object" ? "category" : kind === "profile" ? "account_circle" : "extension";
    return <Icon name={spec?.icon ?? fallback} aria-hidden />;
  };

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
      <TabStrip
        tabs={tabs.map((tab) => ({
          key: tab.key,
          label: tab.kind === "dashboard" ? t("tabs.dashboard") : tab.title,
          active: tab.key === activeKey,
          icon: tabIcon(tab.kind),
          dirty: tab.dirty,
        }))}
        onActivate={(key) => {
          const tab = tabs.find((candidate) => candidate.key === key);
          if (tab) openTab({ kind: tab.kind, ref: tab.ref, title: tab.title });
        }}
        onClose={(key) => {
          const tab = tabs.find((candidate) => candidate.key === key);
          if (tab) void closeGuard(tab.title, tab.dirty, tab.key);
        }}
        onReorder={reorderTab}
        onContextMenu={(key, event) => {
          event.preventDefault();
          setMenu({ x: event.clientX, y: event.clientY, key });
        }}
      />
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
        {active?.kind === "class-list" && <ClassListPage />}
        {active?.kind === "class" && <ClassListPage key={active.key} initialId={Number(active.ref)} />}
        {active?.kind === "language-list" && <LanguagesPage />}
        {active?.kind === "object" && <ObjectTab objectId={Number(active.ref)} />}
        {active?.kind === "language" && <LanguagesPage key={active.key} initialCode={String(active.ref) || "new"} />}
        {active?.kind === "users" && <UsersPage />}
        {active?.kind === "roles" && <RolesPage />}
        {active?.kind === "tags" && <TagsTab />}
        {active?.kind === "predefined-properties" && <PredefinedPropertiesTab />}
        {active?.kind === "fieldcollections" && <FieldCollectionsPage />}
        {active?.kind === "selectoptions" && <SelectOptionsPage />}
        {active?.kind === "quantityvalues" && <QuantityValuesPage />}
        {active?.kind === "emails" && <EmailLogTab />}
        {active?.kind === "eventlog" && <EventLogTab />}
        {active?.kind === "notes" && <NotesOverviewTab />}
        {active?.kind === "seo-robots" && <RobotsPage />}
        {active?.kind === "settings" && <SettingsTab />}
        {active?.kind === "cronjobs" && <CronJobsTab />}
        {active?.kind === "translations" && <TranslationsTab />}
        {active?.kind === "thumbnails" && <ThumbnailsTab configRef={active.ref} />}
        {active?.kind === "video-thumbnails" && <VideoThumbnailsTab configRef={active.ref} />}
        {active?.kind === "recyclebin" && <RecycleBinTab />}
        {active?.kind === "redirects" && <RedirectsPage />}
        {active?.kind === "routes" && <RoutesPage />}
        {active?.kind === "website-settings" && <WebsiteSettingsPage />}
        {active?.kind === "profile" && <ProfilePage />}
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
