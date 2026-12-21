// Asset grid tab: one DataGrid over all assets with search, type
// filter, server-side sorting and paging. The file name is renamed
// right in the cell; other cells open the asset on double-click/Enter.
// Right-click (or the row's more button) shows the same context menu
// as the asset tree; CSV actions stay hidden in asset views.
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiJson } from "../../../api/client";
import { assetGrid, renameAsset, type Asset } from "../../../api/assets";
import { LinkedCell } from "../../ui/LinkedCell";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { deleteSequential, exportCSV, failureSummary } from "../../shared/gridBatch";
import { deleteAssetWithForcePrompt } from "../../shared/deleteWithForce";
import { messageOf } from "../../shared/messages";
import { AssetThumb } from "../../ui/AssetThumb";
import { FolderPreview } from "../../ui/FolderPreview";
import { VideoAssetThumb } from "../../ui/VideoAssetThumb";
import { DataGrid, type GridColumn, type SortState } from "../../ui/DataGrid";
import { Icon } from "../../ui/Icon";
import { PageHead } from "../../ui/PageHead";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { folderGridKey } from "../../ui/gridProfile";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { useAssetMenu } from "./useAssetMenu";
import { formatSize, thumbnailURL } from "./assetDisplay";

// Grid column → server sort key.
const SERVER_SORT: Record<string, string> = {
  linked: "linked",
  filename: "filename",
  size_bytes: "size",
  updated_at: "updated",
  usage_versions: "versions",
  usage_storage: "storage",
};

export function AssetGridTab({ folder, onTiles, poster }: { folder?: Asset; onTiles?: () => void; poster?: string | null } = {}) {
  const t = useT();
  const showCSVExport = false; // Shared by the global asset grid and all folders.
  const typeFilters: { value: string; label: string }[] = [
    { value: "", label: t("common.all") },
    { value: "image", label: t("assets.type_images") },
    { value: "document", label: t("assets.type_documents") },
    { value: "video", label: t("assets.type_videos") },
    { value: "audio", label: t("assets.type_audio") },
    { value: "other", label: t("assets.type_other") },
    { value: "folder", label: t("assets.type_folder") },
  ];
  const openTab = useOpenTab();
  const isAdmin = useAuthStore((state) => Boolean(state.user?.is_admin));
  const csrfToken = useAuthStore((state) => state.csrfToken);
  // First video thumbnail config (for poster previews of videos);
  // null when none exists (videos then show the movie placeholder).
  const [videoPosterConfig, setVideoPosterConfig] = useState<string | null>(poster ?? null);
  useEffect(() => {
    if (folder) { setVideoPosterConfig(poster ?? null); return; }
    let cancelled = false;
    void apiJson<{ name: string }[]>("/video-thumbnails")
      .then((configs) => {
        if (!cancelled && configs.length > 0) {
          setVideoPosterConfig(configs[0].name);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [folder, poster]);
  const [items, setItems] = useState<Asset[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sort, setSort] = useState<SortState>(null);
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  // Row context menu — the same actions (and the same TreeContextMenu
  // component) as the asset navigation, so grid rows behave like
  // tree nodes: open, rename, lock, copy/cut/paste, download,
  // locate in tree, delete (with the shared force prompt).
  const assetMenu = useAssetMenu(() => void load());

  const latest = useRef(0);
  const filters = useMemo(() => ({
    parent_id: folder?.id,
    q: query.trim() || undefined,
    type: typeFilter || undefined,
    sort: sort ? SERVER_SORT[sort.key] : undefined,
    dir: sort?.dir,
  }), [folder?.id, query, typeFilter, sort]);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const result = await assetGrid({ ...filters, page, per_page: 25 });
      if (latest.current !== request) return;
      setItems(result.items);
      setTotal(result.total);
      setPages(Math.max(result.pages, 1));
      setPage(result.page);
      // Selections vanish when the data changes (editor clears the
      // selection on grid refresh too).
      setSelected(new Set());
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      if (latest.current === request) setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const [exporting, setExporting] = useState(false);
  const csvRow = (asset: Asset) => [
    String(asset.id), asset.filename, asset.path, asset.type, String(asset.size_bytes), asset.updated_at,
  ];
  const download = (filename: string, rows: string[][]) => exportCSV(filename,
    [t("assets.export_id"), t("assets.export_name"), t("assets.export_path"), t("assets.export_type"), t("assets.export_size"), t("assets.export_changed")],
    rows,
  );
  const exportPageCSV = () => download(`assets-${folder?.id ?? "all"}-${page}.csv`, items.map(csvRow));
  const exportFolder = async () => {
    if (!folder || exporting) return;
    setExporting(true);
    try {
      const rows: string[][] = [];
      let pages = 1;
      for (let current = 1; current <= pages; current++) {
        const result = await assetGrid({ ...filters, page: current, per_page: 100 });
        if (current === 1) pages = result.pages;
        rows.push(...result.items.map(csvRow));
      }
      download(`assets-${folder.id}.csv`, rows);
    } catch (error) {
      pushErrorToast(messageOf(error));
    } finally {
      setExporting(false);
    }
  };

  // batchDelete removes the selected assets sequentially.
  const batchDelete = async () => {
    if (selected.size === 0) {
      return;
    }
    if (!(await uiConfirm(t("assets.batch_delete_confirm", { count: selected.size }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setBatchBusy(true);
    const ids = [...selected].map(Number);
    const progress = await deleteSequential(ids, (id) => deleteAssetWithForcePrompt(csrfToken ?? "", id), (current) => {
      setBatchProgress(`${current.done}/${current.total}`);
    });
    setBatchBusy(false);
    setBatchProgress(null);
    if (progress.failures.length > 0) {
      pushErrorToast(t("common.batch_failures", { count: progress.failures.length, count2: ids.length, summary: failureSummary(progress.failures) }));
    } else {
      useToastStore.getState().push(t("assets.batch_deleted", { count: ids.length }), "success");
    }
    void load();
  };

  const openAsset = (asset: Asset) => openTab({ kind: "asset", title: asset.path || asset.filename, ref: asset.id });

  const showMenu = (asset: Asset, x: number, y: number) => {
    if (!selected.has(String(asset.id))) {
      setSelected(new Set([String(asset.id)]));
    }
    assetMenu.open(asset, x, y);
  };

  // renameInline saves the file name typed into the cell; a failure
  // rejects so the grid rolls the cell back.
  const renameInline = async (asset: Asset, value: unknown) => {
    const filename = String(value ?? "").trim();
    if (!filename) throw new Error(t("tree.rename_failed"));
    await renameAsset(csrfToken ?? "", asset.id, filename);
    setItems((current) => current.map((candidate) => (candidate.id === asset.id ? { ...candidate, filename } : candidate)));
    notifyTreeChanged();
  };

  const typeLabels = useMemo(() => new Map(typeFilters.map((filter) => [filter.value, filter.label])), [typeFilters]);

  const allColumns: GridColumn<Asset>[] = [
    {
      key: "thumb",
      header: "",
      label: t("assets.col_preview"),
      width: 72,
      sortable: false,
      render: (asset) => (
        <span className="grid-thumb">
          {asset.type === "folder" ? (
            <FolderPreview folderID={asset.id} label={asset.filename} videoPosterConfig={videoPosterConfig} />
          ) : asset.type === "video" && videoPosterConfig ? (
            <VideoAssetThumb assetID={asset.id} configName={videoPosterConfig} label={asset.filename} />
          ) : (
            <AssetThumb src={thumbnailURL(asset)} icon={asset.type === "video" ? "movie" : asset.type === "document" ? "description" : "image"} label={asset.filename} />
          )}
        </span>
      ),
    },
    { key: "id", header: "ID", width: 70, mono: true, align: "end", sortable: false },
    {
      key: "filename",
      header: t("common.name"),
      required: true,
      width: 260,
      type: "text",
      editable: (asset) => !asset.locked,
      render: (asset, value) => (
        <span className="asset-grid-name">
          {asset.locked && <Icon name="lock" aria-hidden />}
          {String(value ?? "")}
        </span>
      ),
    },
    { key: "path", header: t("objects.path_column"), width: 280, mono: true, sortable: false },
    {
      key: "type",
      header: t("common.type"),
      width: 110,
      sortable: false,
      render: (asset) => <span className="studio-pill">{typeLabels.get(asset.type) ?? asset.type}</span>,
    },
    {
      key: "size_bytes",
      header: t("assets.size"),
      width: 110,
      align: "end",
      render: (asset) => formatSize(asset.type === "folder" ? asset.usage?.size_bytes ?? 0 : asset.size_bytes),
    },
    {
      key: "usage_versions",
      header: t("assets.versions"),
      hidden: true,
      width: 100,
      align: "end",
      render: (asset) => String(asset.usage?.version_count ?? ""),
    },
    {
      key: "usage_storage",
      header: t("assets.storage_total"),
      hidden: true,
      width: 140,
      align: "end",
      render: (asset) => (asset.usage ? formatSize(asset.usage.storage_bytes) : ""),
    },
    ...(isAdmin ? [{
      key: "linked", header: t("grid.linked"), width: 130,
      render: (row: Asset) => <LinkedCell linked={row.type === "folder" ? null : row.usage?.linked} />,
    }] : []),
    { key: "updated_at", header: t("common.modified"), width: 170, render: (asset) => new Date(asset.updated_at).toLocaleString() },
  ];
  const profileKey = folder ? folderGridKey("asset", folder.id) : "assets";
  // Translate previous folder column keys without replacing saved profiles.
  const profile = useColumnProfile(profileKey, allColumns, "assets", folder ? {
    preview: "thumb", name: "filename", typeLabel: "type", details: "size_bytes", updatedAt: "updated_at",
  } : undefined);
  const columns = profile.columns;

  return (
    <div className="grid-tab asset-grid">
      <PageHead
        title={folder?.path ?? t("layout.nav_assets")}
        icon="photo_library"
        meta={t("common.entries_count", { count: total })}
        search={(
          <StudioSearchInput
            placeholder={t("assets.search_placeholder")}
            aria-label={t("assets.search_placeholder")}
            clearLabel={t("assets.search_placeholder")}
            value={query}
            onChange={(event) => {
              setPage(1);
              setQuery(event.target.value);
            }}
          />
        )}
      />
      <div className="page-toolbar">
        <StudioSelect
          value={typeFilter}
          options={typeFilters.map((filter) => ({ value: filter.value, label: filter.label }))}
          onChange={(value) => {
            setPage(1);
            setTypeFilter(value);
          }}
        />
        <span className="grid-spacer" />
        {onTiles && <button type="button" className="ghost" onClick={onTiles}><Icon name="grid_view" aria-hidden /> {t("folder.view_tiles")}</button>}
        {profile.control}
        {showCSVExport && (<>
          <button type="button" className="ghost" disabled={loading || items.length === 0} onClick={exportPageCSV}>
            <Icon name="download" aria-hidden /> {t("common.export_csv_page")}
          </button>
          {folder && <button type="button" className="ghost" disabled={loading || exporting || total === 0} onClick={() => void exportFolder()}>
            <Icon name="download" aria-hidden /> {t("assets.export_folder")}
          </button>}
        </>)}
        {selected.size > 0 && (
          <button type="button" className="danger" disabled={batchBusy} onClick={() => void batchDelete()}>
            <Icon name="delete" aria-hidden /> {batchBusy ? batchProgress ?? t("common.delete_busy") : t("common.delete_count", { count: selected.size })}
          </button>
        )}
      </div>
      <DataGrid<Asset>
        rows={items}
        columns={columns}
        rowKey={(asset) => String(asset.id)}
        ariaLabel={t("layout.nav_assets")}
        loading={loading}
        storageKey={profileKey}
        selection={{ selected, onChange: setSelected }}
        sort={sort}
        onSortChange={(next) => {
          setPage(1);
          setSort(next);
        }}
        onRowOpen={openAsset}
        onRowContextMenu={(asset, event) => showMenu(asset, event.clientX, event.clientY)}
        onCellCommit={(asset, key, value) => (key === "filename" ? renameInline(asset, value) : undefined)}
        rowActions={(asset) => (
          <>
            <button type="button" className="icon-button" title={t("common.open")} aria-label={t("common.open")} onClick={() => openAsset(asset)}>
              <Icon name="open_in_new" aria-hidden />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={t("common.actions")}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                showMenu(asset, rect.left, rect.bottom);
              }}
            >
              <Icon name="more_vert" aria-hidden />
            </button>
          </>
        )}
        empty={t("assets.none_found")}
      />
      <div className="grid-pagination">
        <button type="button" className="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <Icon name="keyboard_arrow_left" aria-hidden /> {t("common.back")}
        </button>
        <span>
          {t("common.page_of", { page, pages })}
        </span>
        <button type="button" className="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          {t("common.next")} <Icon name="keyboard_arrow_right" aria-hidden />
        </button>
        <span className="hint">{t("grid.edit_hint")}</span>
      </div>
      {assetMenu.element}
    </div>
  );
}
