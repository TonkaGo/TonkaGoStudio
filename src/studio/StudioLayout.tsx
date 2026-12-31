// The TonkaGo-Studio workspace: navigation on the left (content tree or
// the Verwaltungsbereich), multi-tab workspace on the right.
import { useT } from "./i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useAuthStore } from "./auth/authStore";
import { AdminNavigationMenu } from "./AdminNavigationMenu";
import { bindDragFeedback } from "./ui/dragDrop";
import { AssetTree } from "./tree/AssetTree";
import { DocumentTree } from "./tree/DocumentTree";
import { ObjectTree } from "./tree/ObjectTree";
import { useSidebarSearch } from "./tree/sidebarSearch";
import { useStudioEvents } from "./useStudioEvents";
import { useSdkStore } from "./sdk/sdkStore";
import { listPlugins, type PluginRegistration } from "../api/endpoints";
import { PluginRail, adminRailItems, pluginRailItems } from "./PluginRail";
import { useRailPins } from "./railPins";
import { NotificationBell } from "./ui/NotificationBell";
import { ProfileMenu } from "./ui/ProfileMenu";
import { Icon } from "./ui/Icon";
import { SidebarResizer } from "./ui/SidebarResizer";
import { treeWidth } from "./ui/sidebarWidth";
import { SearchModal } from "./ui/SearchModal";
import { UploadProgressModal } from "./UploadProgressModal";
import { PluginBridgeHost } from "./PluginBridgeHost";
import { ToastStack } from "./ui/ToastStack";
import { SchemaBulkModals } from "./features/schema/SchemaBulkModals";
import { ErrorLogPanel } from "./ui/ErrorLogPanel";
import { useErrorLogStore } from "./ui/errorLogStore";
import { MaintenanceBanner } from "./features/administration/MaintenanceBanner";
import { UpdateButton } from "./workspace/updates";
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
  "notes",
  "seo-robots",
  "recyclebin",
  "settings",
  "translations",
  "thumbnails",
  "video-thumbnails",
  "redirects",
  "routes",
  "website-settings",
  "cronjobs",
];

const PANEL_STORAGE = "tonkago.navPanelOpen";

export function StudioLayout() {
  useEffect(() => bindDragFeedback(document), []);
  const t = useT();
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const navigate = useNavigate();
  const openTab = useOpenTab();
  const [area, setArea] = useState<StudioArea>(
    user?.perspective === "admin" ? "admin" : "content",
  );
  const [contentSection, setContentSection] = useState<ContentSection>("documents");
  // The left panel (content tree or admin navigation) collapses when
  // the active rail entry is clicked again — same in both areas.
  const [panelOpen, setPanelOpen] = useState(() => localStorage.getItem(PANEL_STORAGE) !== "0");
  const setPanel = (open: boolean) => {
    setPanelOpen(open);
    localStorage.setItem(PANEL_STORAGE, open ? "1" : "0");
  };
  const selectContent = (section: ContentSection) => {
    if (area === "content" && contentSection === section) {
      setPanel(!panelOpen);
      return;
    }
    setContentSection(section);
    setArea("content");
    setPanel(true);
  };
  // The gear opens the free-standing administration flyout; the area
  // switches once an entry is chosen (admin pages run full width).
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const adminButtonRef = useRef<HTMLButtonElement>(null);
  const closeAdminMenu = useCallback(() => setAdminMenuOpen(false), []);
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
    let unbind: (() => void) | undefined;
    void listPlugins().then(async registered => {
      if (!active) return;
      setPlugins(registered);
      if (!registered.some(plugin => plugin.studio_module)) {
        useSdkStore.getState().reset();
        return;
      }
      const { bindSdkNavigator, loadStudioModules } = await import("./sdk/studioSdk");
      if (!active) return;
      unbind = bindSdkNavigator(path => navigate(path));
      await loadStudioModules(
        async () => registered,
        url => import(/* @vite-ignore */ url),
        () => active,
      );
    }).catch(err => console.warn("studio modules failed", err));
    return () => {
      active = false;
      unbind?.();
    };
  }, [user, navigate, t]);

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
      useSidebarSearch.getState().setQuery("");
      setContentSection(section);
      setArea("content");
      setPanelOpen(true);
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

  const railButton = (active: boolean) => `studio-rail-button${active ? " rail-button-active" : ""}`;

  return (
    <div className="studio">
      <div className="studio-body">
        <nav className="studio-sidebar-rail" aria-label={t("layout.nav_aria")}>
          <div className="studio-rail-group">
            <button
              type="button"
              className="studio-brand"
              title={t("tabs.dashboard")}
              aria-label={t("tabs.dashboard")}
              onClick={() => openTab({ kind: "dashboard", ref: 0, title: t("tabs.dashboard") })}
            >
              <img src={`${import.meta.env.BASE_URL}favicon-96x96.png`} alt="" />
            </button>
            <button
              type="button"
              className={railButton(area === "content" && contentSection === "documents")}
              aria-label={t("layout.nav_pages")}
              title={t("layout.nav_pages")}
              aria-pressed={area === "content" && contentSection === "documents"}
              onClick={() => selectContent("documents")}
            >
              <Icon name="description" />
            </button>
            <button
              type="button"
              className={railButton(area === "content" && contentSection === "assets")}
              aria-label={t("layout.nav_assets")}
              title={t("layout.nav_assets")}
              aria-pressed={area === "content" && contentSection === "assets"}
              onClick={() => selectContent("assets")}
            >
              <Icon name="inventory_2" />
            </button>
            <button
              type="button"
              className={railButton(area === "content" && contentSection === "objects")}
              aria-label={t("layout.nav_objects")}
              title={t("layout.nav_objects")}
              aria-pressed={area === "content" && contentSection === "objects"}
              onClick={() => selectContent("objects")}
            >
              <Icon name="category" />
            </button>
            <span className="studio-rail-divider" aria-hidden="true" />
            <button
              ref={adminButtonRef}
              type="button"
              className={railButton(area === "admin" || area === "plugins" || adminMenuOpen)}
              aria-label={t("layout.administration")}
              title={t("layout.administration")}
              aria-haspopup="dialog"
              aria-expanded={adminMenuOpen}
              onClick={() => setAdminMenuOpen((current) => !current)}
            >
              <Icon name="settings" />
            </button>
          </div>
          <PluginRail
            items={[
              ...adminRailItems((key) => t(key), (permission) => useAuthStore.getState().hasPermission(permission)),
              ...pluginRailItems(plugins, moduleNav),
            ]}
            activeTab={activeTab}
            onOpen={(item) => {
              if (item.kind === "admin") {
                setArea("admin");
                openTab({ kind: item.adminKind as TabKind, ref: item.ref === "fieldcollections" || item.ref === "selectoptions" ? "" : 0, title: item.label });
                return;
              }
              setArea("plugins");
              openTab({ kind: item.kind, ref: item.ref, title: item.label });
            }}
          />
          <div className="studio-rail-group studio-rail-bottom">
            <button
              type="button"
              className="studio-rail-button"
              aria-label={t("search.title")}
              title={t("search.open_hint")}
              onClick={() => setSearchOpen(true)}
            >
              <Icon name="search" />
            </button>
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
            <UpdateButton isAdmin={user.is_admin} />
            <NotificationBell />
            <ProfileMenu key={user.id} user={user} />
          </div>
        </nav>
        {area === "content" && (
          <aside className="studio-tree" hidden={!panelOpen}>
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
        {area === "content" && panelOpen && <SidebarResizer panel={treeWidth} side="right" />}
        <AdminNavigationMenu
          open={adminMenuOpen}
          anchor={adminButtonRef.current}
          activeTab={activeTab}
          onClose={closeAdminMenu}
          onNavigate={(kind) => setArea(kind === "plugin" || kind === "module" ? "plugins" : "admin")}
        />
        <section className="studio-workspace">
          <MaintenanceBanner />
          <WorkspaceTabs />
        </section>
      </div>
      <UploadProgressModal />
      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <PluginBridgeHost />
      <ToastStack />
      <SchemaBulkModals />
      <ErrorLogPanel open={errorLogOpen} onClose={() => setErrorLogOpen(false)} />
    </div>
  );
}
