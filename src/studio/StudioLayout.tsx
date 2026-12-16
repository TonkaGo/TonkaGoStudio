// The TonkaGo-Studio workspace: navigation on the left (content tree or
// the Verwaltungsbereich), multi-tab workspace on the right.
import { useT } from "./i18n";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useAuthStore } from "./auth/authStore";
import { AdminModuleSidebar } from "./AdminModuleSidebar";
import { AdminNavigationMenu } from "./AdminNavigationMenu";
import { AssetTree } from "./tree/AssetTree";
import { DocumentTree } from "./tree/DocumentTree";
import { ObjectTree } from "./tree/ObjectTree";
import { useSidebarSearch } from "./tree/sidebarSearch";
import { useStudioEvents } from "./useStudioEvents";
import { bindSdkNavigator, loadStudioModules } from "./sdk/studioSdk";
import { useSdkStore } from "./sdk/sdkStore";
import { listPlugins, type PluginRegistration } from "../api/endpoints";
import { PluginRail, adminRailItems, pluginRailItems } from "./PluginRail";
import { useRailPins } from "./railPins";
import { NotificationBell } from "./ui/NotificationBell";
import { ProfileMenu } from "./ui/ProfileMenu";
import { Icon } from "./ui/Icon";
import { SearchModal } from "./ui/SearchModal";
import { UploadProgressModal } from "./UploadProgressModal";
import { PluginBridgeHost } from "./PluginBridgeHost";
import { ToastStack } from "./ui/ToastStack";
import { SchemaBulkModals } from "./features/schema/SchemaBulkModals";
import { ErrorLogPanel } from "./ui/ErrorLogPanel";
import { useErrorLogStore } from "./ui/errorLogStore";
import { WorkspaceTabs } from "./workspace/WorkspaceTabs";
import { tabFromPath, useOpenTab, useTabLocation } from "./workspace/tabRoutes";
import { type TabKind, useTabsStore } from "./workspace/tabsStore";

export type StudioArea = "content" | "admin" | "plugins";
type ContentSection = "documents" | "assets" | "objects";
import { StudioSearchInput } from "./ui/StudioFormElements";

// Kinds that live in the Verwaltungsbereich.
const adminKinds: TabKind[] = [
  "class-list",
  "class",
  "language-list",
  "language",
  "users",
  "roles",
  "tags",
  "predefined-properties",
  "fieldcollections",
  "selectoptions",
  "quantityvalues",
  "emails",
  "recyclebin",
  "settings",
  "translations",
  "thumbnails",
  "video-thumbnails",
];

export function StudioLayout() {
  const t = useT();
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const navigate = useNavigate();
  const openTab = useOpenTab();
  const [area, setArea] = useState<StudioArea>(
    user?.perspective === "admin" ? "admin" : "content",
  );
  const [contentSection, setContentSection] = useState<ContentSection>("documents");
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [plugins, setPlugins] = useState<PluginRegistration[]>([]);
  const moduleNav = useSdkStore((state) => state.nav);
  const activeTab = useTabsStore((state) => state.tabs.find((tab) => tab.key === state.activeKey));
  const query = useSidebarSearch((state) => state.query);
  const setQuery = useSidebarSearch((state) => state.setQuery);
  const [searchOpen, setSearchOpen] = useState(false);
  const [errorLogOpen, setErrorLogOpen] = useState(false);
  const errorCount = useErrorLogStore((state) => state.entries.length);
  // Live updates: element events from the server refresh the trees.
  useStudioEvents(user !== null);

  // Native studio modules (D4): load the bundle modules once the user
  // is known; the SDK's tab navigation rides on the router.
  useEffect(() => {
    if (!user) {
      return;
    }
    let active = true;
    const unbind = bindSdkNavigator((path) => navigate(path));
    void loadStudioModules(
      async () => {
        const registered = await listPlugins();
        if (active) setPlugins(registered);
        return registered;
      },
      (url) => import(/* @vite-ignore */ url),
    ).catch((err) => console.warn("studio modules failed", err));
    return () => {
      active = false;
      unbind();
    };
  }, [user, navigate]);

  // Every tab has its own URL: navigating opens the tab, a reload
  // restores it (and the matching area) from the path.
  useTabLocation();
  // Ctrl+K opens the global search (editor-style quick search).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // "Show in tree" from the document editor (image menu): switch the
  // sidebar to the matching content section so the tree panel is
  // visible, then let the tree locate the element itself.
  useEffect(() => {
    const onLocate = (event: Event) => {
      const section = (event as CustomEvent<{ section?: unknown }>).detail?.section;
      if (section !== "documents" && section !== "assets" && section !== "objects") return;
      setContentSection(section);
      setArea("content");
    };
    window.addEventListener("tonkago:show-section", onLocate);
    return () => window.removeEventListener("tonkago:show-section", onLocate);
  }, []);
  // Per-user rail pinning: load the stored pin list for this user.
  const syncRailPins = useRailPins((state) => state.syncFromUser);
  useEffect(() => {
    syncRailPins(user?.id ?? null, user?.rail_pinned);
  }, [user?.id, user?.rail_pinned, syncRailPins]);

  useEffect(() => {
    const target = tabFromPath(location.pathname);
    if (target && adminKinds.includes(target.kind)) {
      setArea("admin");
    } else if (target?.kind === "plugin" || target?.kind === "module") {
      setArea("plugins");
    }
  }, [location.pathname]);
  useEffect(() => {
    if (!activeTab) {
      return;
    }
    if (adminKinds.includes(activeTab.kind)) {
      setArea("admin");
    } else if (activeTab.kind === "plugin" || activeTab.kind === "module") {
      setArea("plugins");
    } else if (activeTab.kind === "document") {
      setContentSection("documents");
      setArea("content");
    } else if (activeTab.kind === "asset" || activeTab.kind === "asset-grid") {
      setContentSection("assets");
      setArea("content");
    } else if (activeTab.kind === "object" || activeTab.kind === "object-grid") {
      setContentSection("objects");
      setArea("content");
    }
  }, [activeTab?.key]);

  if (!user) {
    return null;
  }

  return (
    <div className="studio">
      <div className="studio-body">
        <nav className="studio-sidebar-rail" aria-label={t("layout.nav_aria")}>
          <div className="studio-rail-group">
            <img className="studio-brand" src={`${import.meta.env.BASE_URL}favicon-96x96.png`} alt="TonkaGo Studio" />
            <ProfileMenu user={user} />
            <button
              type="button"
              className={`studio-rail-button ${area === "admin" || adminMenuOpen ? "rail-button-active" : ""}`}
              aria-label={t("settings.title")}
              title={t("layout.administration")}
              aria-pressed={area === "admin"}
              aria-expanded={adminMenuOpen}
              aria-controls="admin-navigation-menu"
              onClick={() => setAdminMenuOpen((open) => !open)}
            >
              <Icon name="settings" />
            </button>
            <NotificationBell />
            {errorCount > 0 && (
              <button
                type="button"
                className="studio-rail-button studio-error-log-button"
                aria-label={t("errors.log_title")}
                title={t("errors.log_title")}
                onClick={() => setErrorLogOpen(true)}
              >
                <Icon name="error" />
                <span className="studio-error-log-count">{errorCount}</span>
              </button>
            )}
            <button
              type="button"
              className="studio-rail-button"
              aria-label={t("search.title")}
              title={t("search.open_hint")}
              onClick={() => setSearchOpen(true)}
            >
              <Icon name="search" />
            </button>
          </div>
          <PluginRail
            items={[
              ...adminRailItems((key) => t(key), (permission) => useAuthStore.getState().hasPermission(permission)),
              ...pluginRailItems(plugins, moduleNav),
            ]}
            activeTab={activeTab}
            onOpen={(item) => {
              setAdminMenuOpen(false);
              if (item.kind === "admin") {
                setArea("admin");
                openTab({ kind: item.adminKind as TabKind, ref: item.ref === "fieldcollections" || item.ref === "selectoptions" ? "" : 0, title: item.label });
                return;
              }
              setArea("plugins");
              openTab({ kind: item.kind, ref: item.ref, title: item.label });
            }}
          />
          <div className="studio-rail-group studio-rail-content">
            <button
              type="button"
              className={`studio-rail-button ${area === "content" && contentSection === "documents" ? "rail-button-active" : ""}`}
              aria-label={t("layout.nav_pages")}
              title={t("layout.nav_pages")}
              aria-pressed={area === "content" && contentSection === "documents"}
              onClick={() => {
                setContentSection("documents");
                setArea("content");
              }}
            >
              <Icon name="description" />
            </button>
            <button
              type="button"
              className={`studio-rail-button ${area === "content" && contentSection === "assets" ? "rail-button-active" : ""}`}
              aria-label="Assets"
              title="Assets"
              aria-pressed={area === "content" && contentSection === "assets"}
              onClick={() => {
                setContentSection("assets");
                setArea("content");
              }}
            >
              <Icon name="inventory_2" />
            </button>
            <button
              type="button"
              className={`studio-rail-button ${area === "content" && contentSection === "objects" ? "rail-button-active" : ""}`}
              aria-label={t("layout.nav_objects")}
              title={t("layout.nav_objects")}
              aria-pressed={area === "content" && contentSection === "objects"}
              onClick={() => {
                setContentSection("objects");
                setArea("content");
              }}
            >
              <Icon name="category" />
            </button>
          </div>
        </nav>
        {area === "content" && (
          <aside className="studio-tree">
            <StudioSearchInput
              className="tree-search"
              placeholder={t("search.placeholder")}
              aria-label={t("search.placeholder")}
              clearLabel={t("search.placeholder")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="studio-tree-panel" hidden={contentSection !== "documents"}>
              <DocumentTree />
            </div>
            <div className="studio-tree-panel" hidden={contentSection !== "assets"}>
              <AssetTree />
            </div>
            <div className="studio-tree-panel" hidden={contentSection !== "objects"}>
              <ObjectTree />
            </div>
          </aside>
        )}
        {area === "admin" && activeTab && activeTab.kind !== "thumbnails" && activeTab.kind !== "video-thumbnails" && activeTab.kind !== "class-list" && activeTab.kind !== "language" && activeTab.kind !== "language-list" && activeTab.kind !== "selectoptions" && activeTab.kind !== "fieldcollections" && (
          <AdminModuleSidebar kind={activeTab.kind} refValue={activeTab.ref} />
        )}
        <section className="studio-workspace">
          <WorkspaceTabs />
        </section>
      </div>
      <AdminNavigationMenu
        open={adminMenuOpen}
        onClose={() => setAdminMenuOpen(false)}
        onNavigate={(kind) => setArea(kind === "plugin" || kind === "module" ? "plugins" : "admin")}
      />
      <UploadProgressModal />
      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <PluginBridgeHost />
      <ToastStack />
      <SchemaBulkModals />
      <ErrorLogPanel open={errorLogOpen} onClose={() => setErrorLogOpen(false)} />
    </div>
  );
}
