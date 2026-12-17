// FolderOverview: the shared folder page of documents and assets —
// head (folder icon, name, path, counts per type), a filter and a
// tiles/list switch (remembered per kind), then the children as
// cards with a preview tile or as a compact list. Hosts map their
// rows to FolderOverviewItem; opening a child stays with the host.
import { useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import { useT } from "../i18n";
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
  name,
  path,
  items,
  loading,
  emptyText,
  onOpen,
  onItemContextMenu,
}: {
  kind: "document" | "asset";
  name: string;
  path: string;
  items: FolderOverviewItem[];
  loading: boolean;
  emptyText: string;
  onOpen: (item: FolderOverviewItem) => void;
  /** Right click on a tile or list row. */
  onItemContextMenu?: (item: FolderOverviewItem, event: ReactMouseEvent) => void;
}) {
  const t = useT();
  const storageKey = `tonkago.folderView.${kind}`;
  const [view, setView] = useState<ViewMode>(() => (localStorage.getItem(storageKey) === "list" ? "list" : "tiles"));
  const [query, setQuery] = useState("");
  const changeView = (next: ViewMode) => {
    setView(next);
    localStorage.setItem(storageKey, next);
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
        <StudioSearchInput
          value={query}
          placeholder={t("folder.filter_placeholder")}
          aria-label={t("folder.filter_placeholder")}
          clearLabel={t("common.search")}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="folder-overview-views" role="radiogroup" aria-label={t("folder.view")}>
          <button type="button" role="radio" aria-checked={view === "tiles"} className={view === "tiles" ? "is-active" : undefined} title={t("folder.view_tiles")} aria-label={t("folder.view_tiles")} onClick={() => changeView("tiles")}>
            <Icon name="grid_view" aria-hidden />
          </button>
          <button type="button" role="radio" aria-checked={view === "list"} className={view === "list" ? "is-active" : undefined} title={t("folder.view_list")} aria-label={t("folder.view_list")} onClick={() => changeView("list")}>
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
      ) : view === "tiles" ? (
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
      ) : (
        <table className="studio-card-table folder-overview-list">
          <thead>
            <tr>
              <th className="folder-list-preview" aria-hidden />
              <th>{t("common.name")}</th>
              <th>{t("common.type")}</th>
              <th>{t("folder.details")}</th>
              <th>{t("common.modified")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item.id} tabIndex={0} onClick={() => onOpen(item)} onContextMenu={onItemContextMenu ? (event) => { event.preventDefault(); onItemContextMenu(item, event); } : undefined} onKeyDown={(event) => { if (event.key === "Enter") onOpen(item); }}>
                <td className="folder-list-preview"><span>{item.preview}</span></td>
                <td>
                  <strong>{item.name}</strong>
                  {item.sub && <span className="folder-list-sub">{item.sub}</span>}
                </td>
                <td><span className="studio-pill">{item.typeLabel}</span></td>
                <td>
                  <span className="folder-list-details">
                    {item.status}
                    {item.meta && <span>{item.meta}</span>}
                  </span>
                </td>
                <td className="folder-list-date">{item.updatedAt ? new Date(item.updatedAt).toLocaleString() : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
