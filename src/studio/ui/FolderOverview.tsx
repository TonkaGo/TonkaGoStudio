// FolderOverview: the shared folder page of documents and assets —
// head (folder icon, name, path, counts per type), a filter and a
// tiles/list switch (remembered per profile and folder), then the children as
// cards with a preview tile or as a compact list. Hosts map their
// rows to FolderOverviewItem; opening a child stays with the host.
import { StudioButton } from "./StudioButton";
import { useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import { useT } from "../i18n";
import { useAuthStore } from "../auth/authStore";
import { StudioPager } from "./StudioPager";
import { ElementGrid } from "./ElementGrid";
import { StudioSelect } from "./StudioSelect";
import { DataGrid } from "./DataGrid";
import { messageOf } from "../shared/messages";
import { pushErrorToast } from "./toastStore";
import { folderGridKey, useGridProfileStore } from "./gridProfile";
import { useColumnProfile } from "./useColumnProfile";
import { Icon } from "./Icon";
import { StudioSearchInput } from "./StudioFormElements";

export interface FolderOverviewItem {
  id: number;
  name: string;
  /** Secondary line (path, file type). */
  sub?: string;
  /** Grouping label for the head statistics and the list "type" column. */
  typeLabel: string;
  isFolder: boolean;
  /** Preview tile content (thumbnail or icon). */
  preview: ReactNode;
  /** Short facts under the name (size, dimensions ...). */
  meta?: ReactNode;
  /** Status pill (published / draft ...). */
  status?: ReactNode;
  updatedAt?: string;
}

type ViewMode = "tiles" | "list";

export function FolderOverview({
  kind,
  folderId,
  name,
  path,
  items,
  loading,
  emptyText,
  onOpen,
  renderList,
  onItemContextMenu,
}: {
  kind: "document" | "asset";
  folderId: number;
  name: string;
  path: string;
  items: FolderOverviewItem[];
  loading: boolean;
  emptyText: string;
  onOpen: (item: FolderOverviewItem) => void;
  /** Right click on a tile or list row. */
  renderList?: (showTiles: () => void) => ReactNode;
  onItemContextMenu?: (item: FolderOverviewItem, event: ReactMouseEvent) => void;
}) {
  const t = useT();
  const owner = useAuthStore((state) => state.user?.id);
  const profileKey = folderGridKey(kind, folderId);
  const profile = useColumnProfile<FolderOverviewItem>(profileKey, [
    { key: "preview", header: t("common.preview"), width: 105, sortable: false,
      render: (item) => <span className="folder-list-preview"><span>{item.preview}</span></span> },
    { key: "name", header: t("common.name"), required: true, width: 280,
      render: (item) => <span title={item.sub ?? item.name}><strong>{item.name}</strong>
        {item.sub && <span className="folder-list-sub">{item.sub}</span>}</span> },
    { key: "typeLabel", header: t("common.type"), width: 150,
      render: (item) => <span className="studio-pill">{item.typeLabel}</span> },
    { key: "details", header: t("folder.details"), width: 210, sortable: false,
      render: (item) => <span className="folder-list-details">{item.status}{item.meta && item.meta !== item.sub && <span>{item.meta}</span>}</span> },
    { key: "updatedAt", header: t("common.modified"), width: 185,
      render: (item) => item.updatedAt ? new Date(item.updatedAt).toLocaleString() : "" },
    { key: "id", header: "ID", width: 85, hidden: true, mono: true },
  ]);
  const csrf = useAuthStore((state) => state.csrfToken);
  const viewKey = `${profileKey}.view`;
  const savedView = useGridProfileStore((state) => state.owner === owner ? state.layouts[viewKey]?.[0] : undefined);
  const view = savedView === "tiles" ? "tiles" : "list";
  const [savingView, setSavingView] = useState(false);
  const [page, setPage] = useState(1);
  const [type, setType] = useState("");
  const [query, setQuery] = useState("");
  const changeView = async (next: ViewMode) => {
    if (next === view || savingView) return;
    setSavingView(true);
    try {
      await useGridProfileStore.getState().save(csrf ?? "", viewKey, [next]);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setSavingView(false);
    }
  };

  const sorted = useMemo(
    () => [...items].sort((a, b) => (a.isFolder !== b.isFolder ? (a.isFolder ? -1 : 1) : a.name.localeCompare(b.name))),
    [items],
  );
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? sorted.filter((item) => `${item.name} ${item.sub ?? ""} ${item.typeLabel}`.toLowerCase().includes(needle))
    : sorted;
  const stats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.typeLabel, (counts.get(item.typeLabel) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);

  const search = (
        <StudioSearchInput
          value={query}
          placeholder={t("folder.filter_placeholder")}
          aria-label={t("folder.filter_placeholder")}
          clearLabel={t("common.search")}
          onChange={(event) => { setPage(1); setQuery(event.target.value); }}
        />
  );
  if (view === "list") {
    if (renderList) return renderList(() => void changeView("tiles"));
    const rows = type ? visible.filter(item => item.typeLabel === type) : visible;
    const size = 25;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    const current = Math.min(page, pages);
    return (
      <ElementGrid
        kind={kind}
        title={path || name || "/"}
        icon="folder_open"
        total={rows.length}
        search={search}
        toolbar={(
          <>
            <StudioSelect
              value={type}
              options={[
                { value: "", label: t("common.all") },
                ...stats.map(([value, count]) => ({ value, label: `${value} · ${count}` })),
              ]}
              onChange={value => { setType(value); setPage(1); }}
            />
            <span className="grid-spacer" />
            <StudioButton icon="grid_view" variant="ghost" disabled={profile.busy || savingView}
              onClick={() => { setType(""); setPage(1); void changeView("tiles"); }}>
              {t("folder.view_tiles")}
            </StudioButton>
            {profile.control}
          </>
        )}
        pagination={<StudioPager variant="grid" page={current} pages={pages} onPage={setPage} />}
      >
        <DataGrid
          key={profileKey}
          ariaLabel={path || name || "/"}
          storageKey={profileKey}
          rows={rows}
          clientPage={{ page: current, size }}
          columns={profile.columns}
          loading={loading}
          empty={items.length ? t("folder.no_match") : emptyText}
          rowKey={(item) => String(item.id)}
          onRowOpen={onOpen}
          openOnClick
          onRowContextMenu={onItemContextMenu}
        />
      </ElementGrid>
    );
  }

  return (
    <div className={`folder-overview is-${kind}`}>
      <header className="folder-overview-head">
        <span className="folder-overview-icon" aria-hidden><Icon name="folder_open" /></span>
        <div className="folder-overview-titles">
          <h3>{name || "/"}</h3>
          <span className="folder-overview-path" title={path}>{path}</span>
        </div>
        <div className="folder-overview-stats">
          <span className="studio-pill is-primary">{t("folder.items_count", { count: items.length })}</span>
          {stats.map(([label, count]) => (
            <span key={label} className="studio-pill">{label} · {count}</span>
          ))}
        </div>
      </header>

      <div className="folder-overview-toolbar">
        {search}
        <div className="folder-overview-views" role="radiogroup" aria-label={t("folder.view")}>
          <button type="button" disabled={profile.busy || savingView} role="radio" aria-checked={true} className="is-active" title={t("folder.view_tiles")} aria-label={t("folder.view_tiles")} onClick={() => changeView("tiles")}>
            <Icon name="grid_view" aria-hidden />
          </button>
          <button type="button" disabled={profile.busy || savingView} role="radio" aria-checked={false} title={t("folder.view_list")} aria-label={t("folder.view_list")} onClick={() => changeView("list")}>
            <Icon name="view_list" aria-hidden />
          </button>
        </div>
      </div>

      {loading ? (
        <p className="folder-overview-empty">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <div className="folder-overview-empty">
          <Icon name="folder_off" aria-hidden />
          <span>{emptyText}</span>
        </div>
      ) : visible.length === 0 ? (
        <div className="folder-overview-empty">
          <Icon name="search_off" aria-hidden />
          <span>{t("folder.no_match")}</span>
        </div>
      ) : (
        <ul className="folder-overview-tiles">
          {visible.map((item) => (
            <li key={item.id}>
              <button type="button" className={`folder-tile${item.isFolder ? " is-folder" : ""}`} title={item.sub ?? item.name} onClick={() => onOpen(item)} onContextMenu={onItemContextMenu ? (event) => { event.preventDefault(); onItemContextMenu(item, event); } : undefined}>
                <span className="folder-tile-preview">{item.preview}</span>
                <span className="folder-tile-body">
                  <strong>{item.name}</strong>
                  <span className="folder-tile-meta">
                    {item.meta ?? item.typeLabel}
                  </span>
                </span>
                {item.status && <span className="folder-tile-status">{item.status}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
