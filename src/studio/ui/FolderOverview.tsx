// FolderOverview: a folder page over rows that are already loaded
// (documents). Both views use the ElementGrid frame of all lists (path,
// search, filter, paging); only the content is a table or preview tiles.
// Hosts map their rows to FolderOverviewItem; opening a child stays with
// the host. Assets page on the server, see AssetGridTab.
import { useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";

import { useT } from "../i18n";
import { StudioPager } from "./StudioPager";
import { ElementGrid } from "./ElementGrid";
import { StudioSelect } from "./StudioSelect";
import { DataGrid } from "./DataGrid";
import { FolderTiles, type FolderOverviewItem } from "./FolderTiles";
import { folderGridKey } from "./gridProfile";
import { useGridView } from "./useGridView";
import { useColumnProfile } from "./useColumnProfile";
import { StudioSearchInput } from "./StudioFormElements";

export function FolderOverview({
  kind,
  folderId,
  name,
  path,
  items,
  loading,
  emptyText,
  onOpen,
  onItemContextMenu,
  actions,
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
  actions?: React.ReactNode;
  onItemContextMenu?: (item: FolderOverviewItem, event: ReactMouseEvent) => void;
}) {
  const t = useT();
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
  const { view, viewButton } = useGridView(profileKey, profile.busy);
  const [page, setPage] = useState(1);
  const [type, setType] = useState("");
  const [query, setQuery] = useState("");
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

  const rows = type ? visible.filter((item) => item.typeLabel === type) : visible;
  const size = 25;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  const title = path || name || "/";
  const noRows = items.length ? t("folder.no_match") : emptyText;
  return (
    <ElementGrid
      kind={kind}
      title={title}
      icon="folder_open"
      total={rows.length}
      search={(
        <StudioSearchInput
          value={query}
          placeholder={t("folder.filter_placeholder")}
          aria-label={t("folder.filter_placeholder")}
          clearLabel={t("common.search")}
          onChange={(event) => { setPage(1); setQuery(event.target.value); }}
        />
      )}
      toolbar={(
        <>
          <StudioSelect
            value={type}
            options={[
              { value: "", label: t("common.all") },
              ...stats.map(([value, count]) => ({ value, label: `${value} · ${count}` })),
            ]}
            onChange={(value) => { setType(value); setPage(1); }}
          />
          <span className="grid-spacer" />
          {actions}
          {viewButton}
          {view === "list" && profile.control}
        </>
      )}
      pagination={<StudioPager variant="grid" page={current} pages={pages} onPage={setPage} />}
    >
      {view === "tiles" ? (
        <FolderTiles
          items={rows.slice((current - 1) * size, current * size)}
          loading={loading}
          empty={noRows}
          onOpen={onOpen}
          onItemContextMenu={onItemContextMenu}
        />
      ) : (
        <DataGrid
          key={profileKey}
          ariaLabel={title}
          storageKey={profileKey}
          rows={rows}
          clientPage={{ page: current, size }}
          columns={profile.columns}
          loading={loading}
          empty={noRows}
          rowKey={(item) => String(item.id)}
          onRowOpen={onOpen}
          openOnClick
          onRowContextMenu={onItemContextMenu}
        />
      )}
    </ElementGrid>
  );
}
