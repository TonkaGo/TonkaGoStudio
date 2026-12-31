// Single-tab close offers discard. Bulk close keeps dirty tabs open.
import { t, useT } from "../i18n";
import { lazy, Suspense, useEffect, useState } from "react";

import { DashboardTab } from "./DashboardTab";
import { MAX_PINNED_TABS, tabName, useTabsStore, type StudioTab } from "./tabsStore";
import { TabStrip } from "../ui/TabStrip";
import { Icon } from "../ui/Icon";
import { ADMIN_RAIL_SPECS } from "../PluginRail";
import { useOpenTab } from "./tabRoutes";
import { useMissingTabTitles } from "./useTabTitle";
import { useAuthStore } from "../auth/authStore";
import { TreeContextMenu, type MenuItem } from "../tree/SidebarSection";
import { discardTabChanges } from "./discardTabChanges";
import { messageOf } from "../shared/messages";
import { pushErrorToast } from "../ui/toastStore";
import { uiAlert, uiConfirm } from "../ui/dialogs";

import { PluginTab } from "./PluginTab";
import { ErrorBoundary } from "../ErrorBoundary";

// tabTooltip shows the ID and the path of an element, "Asset 3 · /photos/sea.jpg".
function tabTooltip(tab: StudioTab): string | undefined {
  if (!tab.ref || (tab.kind !== "document" && tab.kind !== "asset" && tab.kind !== "object")) return undefined;
  const id = `${t(`common.kind_${tab.kind}`)} ${tab.ref}`;
  return tab.title.startsWith("/") ? `${id} · ${tab.title}` : id;
}

// Keep lazy component identities stable across tab changes.
const ModuleTab = lazy(() => import("./ModuleTab").then(m => ({ default: m.ModuleTab })));
const AssetGridTab = lazy(() => import("../features/assets/AssetGridTab").then(m => ({ default: m.AssetGridTab })));
const AssetTab = lazy(() => import("../features/assets/AssetTab").then(m => ({ default: m.AssetTab })));
const ClassListPage = lazy(() => import("../features/schema/ClassListPage").then(m => ({ default: m.ClassListPage })));
const DocumentTab = lazy(() => import("../features/documents/DocumentTab").then(m => ({ default: m.DocumentTab })));
const LanguagesPage = lazy(() => import("../features/administration/LanguagesPage").then(m => ({ default: m.LanguagesPage })));
const ObjectGridTab = lazy(() => import("../features/objects/ObjectGridTab").then(m => ({ default: m.ObjectGridTab })));
const ObjectTab = lazy(() => import("../features/objects/ObjectTab").then(m => ({ default: m.ObjectTab })));
const CronJobsTab = lazy(() => import("../features/administration/SettingsTab").then(m => ({ default: m.CronJobsTab })));
const SettingsTab = lazy(() => import("../features/administration/SettingsTab").then(m => ({ default: m.SettingsTab })));
const ThumbnailsTab = lazy(() => import("../features/thumbnails/ThumbnailsTab").then(m => ({ default: m.ThumbnailsTab })));
const VideoThumbnailsTab = lazy(() => import("../features/thumbnails/VideoThumbnailsTab").then(m => ({ default: m.VideoThumbnailsTab })));
const RecycleBinTab = lazy(() => import("../features/administration/RecycleBinTab").then(m => ({ default: m.RecycleBinTab })));
const RedirectsPage = lazy(() => import("../features/administration/RedirectsPage").then(m => ({ default: m.RedirectsPage })));
const RoutesPage = lazy(() => import("../features/administration/RoutesPage").then(m => ({ default: m.RoutesPage })));
const WebsiteSettingsPage = lazy(() => import("../features/administration/WebsiteSettingsPage").then(m => ({ default: m.WebsiteSettingsPage })));
const RobotsPage = lazy(() => import("../features/seo/RobotsPage").then(m => ({ default: m.RobotsPage })));
const RolesPage = lazy(() => import("../features/administration/RolesPage").then(m => ({ default: m.RolesPage })));
const TagsTab = lazy(() => import("../features/administration/TagsTab").then(m => ({ default: m.TagsTab })));
const PredefinedPropertiesTab = lazy(() => import("../features/administration/PredefinedPropertiesTab").then(m => ({ default: m.PredefinedPropertiesTab })));
const FieldCollectionsPage = lazy(() => import("../features/schema/FieldCollectionsPage").then(m => ({ default: m.FieldCollectionsPage })));
const SelectOptionsPage = lazy(() => import("../features/schema/SelectOptionsPage").then(m => ({ default: m.SelectOptionsPage })));
const QuantityValuesPage = lazy(() => import("../features/schema/QuantityValuesPage").then(m => ({ default: m.QuantityValuesPage })));
const EmailLogTab = lazy(() => import("../features/administration/EmailLogTab").then(m => ({ default: m.EmailLogTab })));
const ErrorLogTab = lazy(() => import("../features/administration/ErrorLogTab").then(m => ({ default: m.ErrorLogTab })));
const TranslationStatusTab = lazy(() => import("../features/translations/TranslationStatusTab").then(m => ({ default: m.TranslationStatusTab })));
const EventLogTab = lazy(() => import("../features/administration/EventLogTab").then(m => ({ default: m.EventLogTab })));
const NotesOverviewTab = lazy(() => import("../features/administration/NotesOverviewTab").then(m => ({ default: m.NotesOverviewTab })));
const TranslationsTab = lazy(() => import("../features/translations/TranslationsTab").then(m => ({ default: m.TranslationsTab })));
const ProfilePage = lazy(() => import("../features/profile/ProfilePage").then(m => ({ default: m.ProfilePage })));
const UsersPage = lazy(() => import("../features/administration/UsersPage").then(m => ({ default: m.UsersPage })));

function TabLoading() {
  const t = useT();
  return <p className="hint" role="status">{t("common.loading")}</p>;
}

// Restored background documents must not acquire edit locks on login.
// Once opened, keep the editor mounted for drafts, selection and undo.
function DocumentPane({ active, id }: { active: boolean; id: number }) {
  const [visited, setVisited] = useState(active);
  useEffect(() => {
    if (active) setVisited(true);
  }, [active]);
  if (!active && !visited) return null;
  return (
    <div className="document-tab-container" hidden={!active}>
      <ErrorBoundary>
        <Suspense fallback={<TabLoading />}>
          <DocumentTab documentId={id} />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}

// Both close buttons and the context menu use the same discard path.
async function closeGuard(title: string, dirty: boolean, key: string): Promise<void> {
  if (dirty) {
    const confirmed = await uiConfirm(t("tabs.discard_close_confirm", { key: title }), {
      title: t("common.unsaved"),
      confirmLabel: t("tabs.discard_close"),
      danger: true,
    });
    if (!confirmed) return;
    try {
      await discardTabChanges(key);
    } catch (error) {
      pushErrorToast(messageOf(error));
      return;
    }
  }
  useTabsStore.getState().forceClose(key);
}

// closeBulk closes the given clean tabs and reports the dirty ones that
// stay open.
async function closeBulk(titles: Map<string, string>, keys: string[]): Promise<void> {
  const remaining = useTabsStore.getState().closeTabs(keys);
  if (remaining.length > 0) {
    const names = remaining.map((key) => t("common.quoted", { text: titles.get(key) ?? key })).join(", ");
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
  const setPinned = useTabsStore((state) => state.setPinned);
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

  const tabIconName = (kind: string) => {
    const spec = ADMIN_RAIL_SPECS.find((candidate) => candidate.kind === kind);
    const fallback = kind === "dashboard" ? "home" : kind === "document" ? "description" : kind === "asset" ? "image" : kind === "object" ? "category" : kind === "profile" ? "account_circle" : "extension";
    return spec?.icon ?? fallback;
  };
  // A pinned tab in the background needs no name, unless another pinned tab
  // has the same icon.
  const iconOnly = (tab: StudioTab) =>
    !!tab.pinned && tab.key !== activeKey &&
    tabs.filter((other) => other.pinned && tabIconName(other.kind) === tabIconName(tab.kind)).length === 1;

  const active = tabs.find((tab) => tab.key === activeKey);
  useMissingTabTitles(tabs, activeKey);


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
    // Pinned tabs stay when several are closed at once.
    const closable = tabs.filter((tab) => !tab.pinned);
    const others = closable.filter((tab) => tab.key !== key).map((tab) => tab.key);
    const pinned = tabs.find((tab) => tab.key === key)?.pinned ?? false;
    const full = !pinned && tabs.length - closable.length >= MAX_PINNED_TABS;
    const titles = new Map(tabs.map((tab) => [tab.key, tab.title]));
    const dirty = tabs.find((tab) => tab.key === key)?.dirty ?? false;
    const items: MenuItem[] = [
      { label: t("tabs.close"), icon: "close", action: () => void closeGuard(titles.get(key) ?? "", dirty, key) },
      {
        icon: pinned ? "keep_off" : "push_pin",
        label: pinned ? t("tabs.unpin") : full ? t("tabs.pin_full", { count: MAX_PINNED_TABS }) : t("tabs.pin"),
        disabled: full,
        action: () => setPinned(key, !pinned),
      },
      { label: "", separator: true },
      { label: t("tabs.close_others"), icon: "tab_close", action: () => void closeBulk(titles, others) },
      {
        icon: "playlist_remove",
        label: t("tabs.close_unchanged"),
        action: () => void closeBulk(titles, closable.filter((tab) => !tab.dirty).map((tab) => tab.key)),
      },
      { label: t("tabs.close_all"), icon: "clear_all", action: () => void closeBulk(titles, closable.map((tab) => tab.key)) },
    ];
    if (dirty) {
      items.push({
        icon: "delete",
        label: t("tabs.discard_close"),
        danger: true,
        action: () => void closeGuard(titles.get(key) ?? "", true, key),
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
          label: tab.kind === "dashboard" ? t("tabs.dashboard") : tabName(tab),
          tooltip: tabTooltip(tab),
          active: tab.key === activeKey,
          icon: <Icon name={tabIconName(tab.kind)} aria-hidden />,
          iconOnly: iconOnly(tab),
          dirty: tab.dirty,
          pinned: tab.pinned,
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
        onUnpin={(key) => setPinned(key, false)}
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
        <ErrorBoundary key={active?.kind}>
          <Suspense fallback={<TabLoading />}>
            {active?.kind === "class-list" && <ClassListPage />}
            {active?.kind === "class" && <ClassListPage key={active.key} initialId={Number(active.ref)} />}
            {active?.kind === "language-list" && <LanguagesPage />}
            {active?.kind === "object" && <ObjectTab objectId={Number(active.ref)} />}
            {active?.kind === "language" && <LanguagesPage key={active.key} initialCode={String(active.ref) || "new"} />}
            {active?.kind === "users" && <UsersPage />}
            {active?.kind === "roles" && <RolesPage />}
            {active?.kind === "tags" && <TagsTab />}
            {active?.kind === "predefined-properties" && <PredefinedPropertiesTab />}
            {active?.kind === "fieldcollections" && <FieldCollectionsPage key={active.key} initialKey={String(active.ref)} />}
            {active?.kind === "selectoptions" && <SelectOptionsPage key={active.key} initialKey={String(active.ref)} />}
            {active?.kind === "quantityvalues" && <QuantityValuesPage />}
            {active?.kind === "emails" && <EmailLogTab />}
            {active?.kind === "eventlog" && <EventLogTab />}
            {active?.kind === "errorlog" && <ErrorLogTab />}
            {active?.kind === "translation-status" && <TranslationStatusTab />}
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
            {active?.kind === "module" && <ModuleTab moduleRef={String(active.ref)} />}
            {active?.kind === "object-grid" && <ObjectGridTab />}
          </Suspense>
        </ErrorBoundary>
        {tabs.filter((tab) => tab.kind === "document").map((tab) => (
          <DocumentPane key={tab.key} active={active?.key === tab.key} id={Number(tab.ref)} />
        ))}
        {active?.kind === "plugin" && <PluginTab route={String(active.ref)} />}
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
