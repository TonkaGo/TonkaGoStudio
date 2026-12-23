// Asset grid tab: all assets, or the children of one folder, with search,
// type filter, server-side sorting and paging. List and preview tiles
// share the header, filters and pager. In the list the file name is
// renamed right in the cell; other cells open the asset on double-click.
// Right-click (or the row's more button) shows the same context menu
// as the asset tree; CSV actions stay hidden in asset views.
import { StudioCheckbox } from "../../ui/StudioFormElements";
import { LicensePill } from "./assetLicense";
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiJson } from "../../../api/client";
import { assetGrid, renameAsset, type Asset } from "../../../api/assets";
import { LinkedCell } from "../../ui/LinkedCell";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { deleteSequential, exportCSV, failureSummary } from "../../shared/gridBatch";
import { deleteAssetWithForcePrompt } from "../../shared/deleteWithForce";
import { EMPTY_ASSET_FILTER, parseAssetFilter, type AssetGridFilterState } from "../../shared/gridFilters";
import { messageOf } from "../../shared/messages";
import { listLanguages, type Language } from "../../../api/languages";
import { BulkEditDialog, type BulkField } from "../../ui/BulkEditDialog";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { GridFilterControl } from "../../ui/GridFilterControl";
import { TagSelect } from "../../ui/TagSelect";
import { AssetThumb } from "../../ui/AssetThumb";
import { FolderPreview } from "../../ui/FolderPreview";
import { VideoAssetThumb } from "../../ui/VideoAssetThumb";
import { DataGrid, type GridColumn, type SortState } from "../../ui/DataGrid";
import { Icon } from "../../ui/Icon";
import { StudioPager } from "../../ui/StudioPager";
import { ElementGrid } from "../../ui/ElementGrid";
import { uiConfirmDelete } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { FolderTiles, type FolderOverviewItem } from "../../ui/FolderTiles";
import { folderGridKey } from "../../ui/gridProfile";
import { useGridRefresh } from "../../ui/useGridRefresh";
import { useGridView } from "../../ui/useGridView";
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

export function AssetGridTab({ folder, poster }: { folder?: Asset; poster?: string | null } = {}) {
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
  const [extra, setExtra] = useState({ tag: 0, missing: "", updated_from: "", updated_to: "", duplicates: false, license: "" } as Omit<AssetGridFilterState, "q" | "type">);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [languages, setLanguages] = useState<Language[]>([]);
  useEffect(() => {
    void listLanguages().then((all) => setLanguages(all.filter((entry) => entry.active))).catch(() => undefined);
  }, []);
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
    ...extra,
    sort: sort ? SERVER_SORT[sort.key] : undefined,
    dir: sort?.dir,
  }), [folder?.id, query, typeFilter, extra, sort]);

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
  useGridRefresh(() => void load(), selected.size > 0 || batchBusy);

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
    if (!(await uiConfirmDelete(t("assets.batch_delete_confirm", { count: selected.size })))) {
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

  const preview = (asset: Asset) => (
    asset.type === "folder" ? (
      <FolderPreview folderID={asset.id} label={asset.filename} videoPosterConfig={videoPosterConfig} />
    ) : asset.type === "video" && videoPosterConfig ? (
      <VideoAssetThumb assetID={asset.id} configName={videoPosterConfig} label={asset.filename} />
    ) : (
      <AssetThumb src={thumbnailURL(asset)} icon={asset.type === "video" ? "movie" : asset.type === "document" ? "description" : "image"} label={asset.filename} />
    )
  );

  const tileOf = (asset: Asset): FolderOverviewItem => ({
    id: asset.id,
    name: asset.filename,
    sub: asset.path,
    typeLabel: typeLabels.get(asset.type) ?? asset.type,
    isFolder: asset.type === "folder",
    preview: preview(asset),
    meta: asset.type === "folder" ? undefined : [
      asset.filename.includes(".") ? asset.filename.split(".").pop()?.toUpperCase() : "",
      asset.width && asset.height ? `${asset.width} × ${asset.height}` : "",
      formatSize(asset.size_bytes),
    ].filter(Boolean).join(" · "),
  });

  const allColumns: GridColumn<Asset>[] = [
    {
      key: "thumb",
      header: "",
      label: t("assets.col_preview"),
      width: 72,
      sortable: false,
      render: (asset) => (
        <span className="grid-thumb">
          {preview(asset)}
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
    {
      key: "license_until",
      header: t("assets.license_until"),
      hidden: true,
      width: 140,
      sortable: false,
      render: (asset) => <LicensePill until={asset.metadata?.license_until} />,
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
  const { view, viewButton } = useGridView(profileKey, profile.busy);
  // Tiles show no selection, so none may stay active behind them.
  useEffect(() => setSelected(new Set()), [view]);
  const activeExtras = Object.values(extra).filter(Boolean).length;
  const bulkFields: BulkField[] = [
    { name: "title", label: t("grid.meta_title"), type: "input", localized: true },
    { name: "alt", label: t("grid.meta_alt"), type: "input", localized: true },
    { name: "seo_description", label: t("grid.meta_seo_description"), type: "textarea", localized: true },
    { name: "copyright", label: t("grid.meta_copyright"), type: "input" },
    { name: "license", label: t("assets.license"), type: "input" },
    { name: "license_until", label: t("assets.license_until"), type: "date" },
  ];
  const empty = folder && !query.trim() && !typeFilter && activeExtras === 0 ? t("assets.empty_folder_hint") : t("assets.none_found");

  return (
    <ElementGrid
      kind="asset"
      title={folder?.path ?? t("layout.nav_assets")}
      icon={folder ? "folder_open" : "photo_library"}
      total={total}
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
      pagination={<StudioPager variant="grid" page={page} pages={pages} onPage={setPage} />}
      toolbar={(
        <>
          <StudioSelect
            value={typeFilter}
            options={typeFilters.map((filter) => ({ value: filter.value, label: filter.label }))}
            onChange={(value) => {
              setPage(1);
              setTypeFilter(value);
            }}
          />
          <GridFilterControl<AssetGridFilterState>
            grid="asset"
            value={parseAssetFilter({ q: query.trim(), type: typeFilter, ...extra })}
            empty={EMPTY_ASSET_FILTER}
            active={activeExtras}
            parse={parseAssetFilter}
            onApply={({ q, type, ...rest }) => {
              setPage(1);
              setQuery(q);
              setTypeFilter(type);
              setExtra(rest);
            }}
          >
            {(draft, change) => (
              <>
                <div className="field">
                  <span>{t("common.type")}</span>
                  <StudioSelect value={draft.type} ariaLabel={t("common.type")} options={typeFilters} onChange={(type) => change({ type })} />
                </div>
                <div className="field">
                  <span>{t("grid.tag")}</span>
                  <TagSelect value={draft.tag} emptyLabel={t("common.all")} ariaLabel={t("grid.tag")} onChange={(tag) => change({ tag })} />
                </div>
                <div className="field">
                  <span>{t("grid.missing")}</span>
                  <StudioSelect
                    value={draft.missing}
                    ariaLabel={t("grid.missing")}
                    options={[
                      { value: "", label: "—" },
                      { value: "title", label: t("grid.meta_title") },
                      { value: "alt", label: t("grid.meta_alt") },
                      { value: "copyright", label: t("grid.meta_copyright") },
                      { value: "license", label: t("assets.license") },
                    ]}
                    onChange={(missing) => change({ missing: missing as AssetGridFilterState["missing"] })}
                  />
                </div>
                <div className="field">
                  <span>{t("assets.license")}</span>
                  <StudioSelect
                    value={draft.license}
                    ariaLabel={t("assets.license")}
                    options={[
                      { value: "", label: t("common.all") },
                      { value: "soon", label: t("assets.license_soon") },
                      { value: "expired", label: t("assets.license_expired") },
                    ]}
                    onChange={(license) => change({ license: license as AssetGridFilterState["license"] })}
                  />
                </div>
                <label className="class-layout-check">
                  <StudioCheckbox checked={draft.duplicates} onChange={(event) => change({ duplicates: event.target.checked })} />
                  {t("assets.only_duplicates")}
                </label>
                <div className="field">
                  <span>{t("grid.updated_from")}</span>
                  <DateTimePicker value={draft.updated_from} ariaLabel={t("grid.updated_from")} onChange={(date) => change({ updated_from: date ?? "" })} />
                </div>
                <div className="field">
                  <span>{t("grid.updated_to")}</span>
                  <DateTimePicker value={draft.updated_to} ariaLabel={t("grid.updated_to")} onChange={(date) => change({ updated_to: date ?? "" })} />
                </div>
              </>
            )}
          </GridFilterControl>
          <span className="grid-spacer" />
          {viewButton}
          {view === "list" && profile.control}
          {showCSVExport && (<>
            <StudioButton icon="download" variant="ghost" disabled={loading || items.length === 0} onClick={exportPageCSV}>
              {t("common.export_csv_page")}
            </StudioButton>
            {folder && <StudioButton icon="download" variant="ghost" disabled={loading || exporting || total === 0} onClick={() => void exportFolder()}>
              {t("assets.export_folder")}
            </StudioButton>}
          </>)}
          {view === "list" && selected.size > 0 && (
            <StudioButton icon="edit_note" disabled={batchBusy} onClick={() => setBulkOpen(true)}>
              {t("grid.bulk_edit", { count: selected.size })}
            </StudioButton>
          )}
          {view === "list" && selected.size > 0 && (
            <StudioButton busy={batchBusy} busyLabel={batchProgress ?? t("common.delete_busy")} icon="delete" variant="danger" onClick={() => void batchDelete()}>
              {t("common.delete_count", { count: selected.size })}
            </StudioButton>
          )}
        </>
      )}
    >
      {view === "tiles" ? (
        <FolderTiles
          items={items.map(tileOf)}
          loading={loading && items.length === 0}
          empty={empty}
          onOpen={(item) => openTab({ kind: "asset", title: item.sub || item.name, ref: item.id })}
          onItemContextMenu={(item, event) => {
            const asset = items.find((candidate) => candidate.id === item.id);
            if (asset) assetMenu.open(asset, event.clientX, event.clientY);
          }}
        />
      ) : (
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
              <StudioButton icon="open_in_new" variant="icon-button" title={t("common.open")} aria-label={t("common.open")} onClick={() => openAsset(asset)} />
              <StudioButton icon="more_vert"
                variant="icon-button"
                aria-label={t("common.actions")}
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  showMenu(asset, rect.left, rect.bottom);
                }} />
            </>
          )}
          empty={empty}
        />
      )}
      {bulkOpen && (
        <BulkEditDialog
          grid="asset"
          ids={[...selected].map(Number)}
          fields={bulkFields}
          languages={languages}
          language={(languages.find((entry) => entry.is_default) ?? languages[0])?.code ?? ""}
          onClose={() => setBulkOpen(false)}
          onDone={() => {
            setBulkOpen(false);
            void load();
          }}
        />
      )}
      {assetMenu.element}
    </ElementGrid>
  );
}
