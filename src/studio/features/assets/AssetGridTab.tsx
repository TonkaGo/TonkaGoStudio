// Asset grid tab: one DataGrid over all assets with search, type
// filter, server-side sorting and paging. The file name is renamed
// right in the cell; other cells open the asset on double-click/Enter.
// Right-click (or the row's more button) shows the same context menu
// as the asset tree; CSV export and batch delete in the toolbar.
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useState } from "react";

import { apiJson } from "../../../api/client";
import { assetContentURL, assetGrid, listAssetChildren, renameAsset, setAssetLocked, type Asset } from "../../../api/assets";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { deleteSequential, exportCSV, failureSummary } from "../../shared/gridBatch";
import { deleteAssetWithForcePrompt } from "../../shared/deleteWithForce";
import { pickAndReplaceAsset, clearAssetThumbnailsWithFeedback, ShareAssetDialog } from "../../shared/assetActions";
import { messageOf } from "../../shared/messages";
import { AssetThumb } from "../../ui/AssetThumb";
import { FolderPreview } from "../../ui/FolderPreview";
import { VideoAssetThumb } from "../../ui/VideoAssetThumb";
import { DataGrid, type GridColumn, type SortState } from "../../ui/DataGrid";
import { Icon } from "../../ui/Icon";
import { PageHead } from "../../ui/PageHead";
import { uiAlert, uiConfirm, uiPrompt } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { TreeContextMenu, notifyTreeChanged, type MenuItem } from "../../tree/SidebarSection";
import { cutToClipboard, copyToClipboard, pasteFromClipboard } from "../../tree/clipboardActions";
import { useClipboardEntry } from "../../tree/clipboardStore";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { ColumnChooserDialog } from "../../ui/ColumnChooserDialog";
import { resolveColumnKeys, useGridProfileStore, type ColumnDef } from "../../ui/gridProfile";
import { locateInTree as locateElement } from "../../tree/locate";

// thumbnailURL serves the small thumbnail of an image asset via the
// admin API (requires authentication, no public reference check).
// Videos have no image thumbnail; their poster frame comes from the
// video rendition pipeline (see VideoAssetThumb).
export function thumbnailURL(asset: Asset): string | null {
  if (asset.type !== "image") {
    return null;
  }
  return `/admin/api/v1/assets/${asset.id}/thumb/thumb`;
}

// videoPosterURL serves the poster frame of a video asset under a
// named video thumbnail config. The first request triggers the
// background rendering (404 until the rendition is done).
export function videoPosterURL(asset: Asset, configName: string): string {
  return `/admin/api/v1/assets/${asset.id}/video-poster/${configName}`;
}

const SIZE_UNITS = ["B", "KB", "MB", "GB", "TB"];

// Always the largest fitting unit (binary steps), two decimals from KB up:
// 1.50 GB, 2.00 TB — so sizes keep one notation.
export function formatSize(bytes: number): string {
  let value = Math.max(0, bytes || 0);
  let unit = 0;
  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  // 1023.999 KB rounds to 1024.00: step up instead.
  if (unit > 0 && unit < SIZE_UNITS.length - 1 && Number(value.toFixed(2)) >= 1024) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${Math.round(value)} B` : `${value.toFixed(2)} ${SIZE_UNITS[unit]}`;
}

// Grid column → server sort key.
const SERVER_SORT: Record<string, string> = {
  filename: "filename",
  size_bytes: "size",
  updated_at: "updated",
  usage_versions: "versions",
  usage_storage: "storage",
};

const GRID_KEY = "assets";

export function AssetGridTab() {
  const t = useT();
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
  const csrfToken = useAuthStore((state) => state.csrfToken);
  // First video thumbnail config (for poster previews of videos);
  // null when none exists (videos then show the movie placeholder).
  const [videoPosterConfig, setVideoPosterConfig] = useState<string | null>(null);
  useEffect(() => {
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
  }, []);
  const [items, setItems] = useState<Asset[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sort, setSort] = useState<SortState>(null);
  // Visible columns and their order come from the user's profile.
  const savedColumns = useGridProfileStore((state) => state.layouts[GRID_KEY]);
  const loadProfile = useGridProfileStore((state) => state.load);
  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [chooserBusy, setChooserBusy] = useState(false);
  const columnDefs: ColumnDef[] = [
    { key: "thumb", label: t("assets.col_preview"), byDefault: true },
    { key: "id", label: "ID", byDefault: true },
    { key: "filename", label: t("common.name"), required: true, byDefault: true },
    { key: "path", label: t("objects.path_column"), byDefault: true },
    { key: "type", label: t("common.type"), byDefault: true },
    { key: "size_bytes", label: t("assets.size"), byDefault: true },
    { key: "usage_versions", label: t("assets.versions") },
    { key: "usage_storage", label: t("assets.storage_total") },
    { key: "updated_at", label: t("common.modified"), byDefault: true },
  ];
  const saveColumns = async (keys: string[]) => {
    setChooserBusy(true);
    try {
      await useGridProfileStore.getState().save(csrfToken ?? "", GRID_KEY, keys);
      setChooserOpen(false);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setChooserBusy(false);
    }
  };
  const resetColumns = async () => {
    setChooserBusy(true);
    try {
      await useGridProfileStore.getState().reset(csrfToken ?? "", GRID_KEY);
      setChooserOpen(false);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setChooserBusy(false);
    }
  };
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  // Row context menu — the same actions (and the same TreeContextMenu
  // component) as the asset navigation, so grid rows behave like
  // tree nodes: open, rename, lock, copy/cut/paste, download,
  // locate in tree, delete (with the shared force prompt).
  const [menu, setMenu] = useState<{ asset: Asset; x: number; y: number } | null>(null);
  const [shareAsset, setShareAsset] = useState<Asset | null>(null);
  const clipboard = useClipboardEntry("asset");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await assetGrid({
        q: query.trim() || undefined,
        type: typeFilter || undefined,
        sort: sort ? SERVER_SORT[sort.key] : undefined,
        dir: sort ? sort.dir : undefined,
        page,
        per_page: 25,
      });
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
      setLoading(false);
    }
  }, [query, typeFilter, sort, page]);

  useEffect(() => {
    void load();
  }, [load]);

  // exportPageCSV downloads the current page (Grid 2.0 batch action).
  const exportPageCSV = () => {
    exportCSV(
      `assets-seite-${page}.csv`,
      [t("assets.export_id"), t("assets.export_name"), t("assets.export_path"), t("assets.export_type"), t("assets.export_size"), t("assets.export_changed")],
      items.map((asset) => [
        String(asset.id), asset.filename, asset.path, asset.type, String(asset.size_bytes), asset.updated_at,
      ]),
    );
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

  const renameFromMenu = async (asset: Asset) => {
    const newName = await uiPrompt(t("tree.rename_prompt"), asset.filename, { title: t("common.rename") });
    if (!newName || newName === asset.filename) {
      return;
    }
    try {
      await renameAsset(csrfToken ?? "", asset.id, newName);
      notifyTreeChanged();
      void load();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.rename_failed") });
    }
  };

  const toggleLockFromMenu = async (asset: Asset) => {
    try {
      await setAssetLocked(csrfToken ?? "", asset.id, !asset.locked);
      notifyTreeChanged();
      void load();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.lock_failed") });
    }
  };

  const removeFromMenu = async (asset: Asset) => {
    let message = t("tree.delete_confirm", { path: asset.path });
    if (asset.type === "folder") {
      try {
        const children = await listAssetChildren(asset.id);
        if (children.length > 0) {
          message =
            t("tree.delete_confirm_with_children", { path: asset.path }) +
            "\n" +
            (children.length === 1 ? t("tree.delete_children_one") : t("tree.delete_children_many", { count: children.length }));
        }
      } catch {
        // Keep the plain confirmation when the child list cannot load.
      }
    }
    if (!(await uiConfirm(message, { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    try {
      await deleteAssetWithForcePrompt(csrfToken ?? "", asset.id);
      notifyTreeChanged();
      void load();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.delete_failed") });
    }
  };

  const locateInTree = (asset: Asset) => {
    locateElement("asset", asset.id);
  };

  const menuItems = (asset: Asset): MenuItem[] => [
    { label: t("common.edit"), icon: "edit", action: () => openTab({ kind: "asset", title: asset.path || asset.filename, ref: asset.id }) },
    { label: t("common.rename"), icon: "edit", action: () => void renameFromMenu(asset) },
    {
      label: asset.locked ? t("tree.unlock") : t("tree.lock"),
      icon: asset.locked ? "lock_open" : "lock",
      action: () => void toggleLockFromMenu(asset),
    },
    { label: "", separator: true },
    { label: t("tree.copy"), icon: "content_copy", action: () => copyToClipboard("asset", asset.id, asset.filename || asset.path) },
    { label: t("tree.cut"), icon: "content_cut", action: () => cutToClipboard("asset", asset.id, asset.filename || asset.path) },
    {
      label: t("tree.paste"),
      icon: "content_paste",
      disabled: clipboard == null || asset.type !== "folder",
      action: () => {
        void pasteFromClipboard(csrfToken ?? "", "asset", asset.type === "folder" ? asset.id : null).then(() => {
          notifyTreeChanged();
          void load();
        });
      },
    },
    { label: "", separator: true },
    { label: t("assets.download"), icon: "download", action: () => window.open(`${assetContentURL(asset.id)}?download=1`, "_blank", "noopener") },
    { label: t("elements.locate_in_tree"), icon: "account_tree", action: () => locateInTree(asset) },
    ...(asset.type !== "folder"
      ? [{
          label: t("assets.upload_new_version"),
          icon: "upload",
          action: () => void pickAndReplaceAsset(asset).then((ok) => {
            if (ok) {
              notifyTreeChanged();
              void load();
            }
          }),
        }]
      : []),
    ...(asset.type === "image" || asset.type === "video"
      ? [{
          label: t("assets.clear_thumbnails"),
          icon: "refresh",
          action: () => void clearAssetThumbnailsWithFeedback(csrfToken ?? "", asset.id).then((ok) => {
            if (ok) {
              void load();
            }
          }),
        }]
      : []),
    { label: t("assets.share_via_notification"), icon: "send", action: () => setShareAsset(asset) },
    { label: "", separator: true },
    { label: t("common.delete"), icon: "delete", danger: true, action: () => void removeFromMenu(asset) },
  ];

  const openAsset = (asset: Asset) => openTab({ kind: "asset", title: asset.path || asset.filename, ref: asset.id });

  const showMenu = (asset: Asset, x: number, y: number) => {
    if (!selected.has(String(asset.id))) {
      setSelected(new Set([String(asset.id)]));
    }
    setMenu({ asset, x, y });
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
      width: 100,
      align: "end",
      render: (asset) => String(asset.usage?.version_count ?? ""),
    },
    {
      key: "usage_storage",
      header: t("assets.storage_total"),
      width: 140,
      align: "end",
      render: (asset) => (asset.usage ? formatSize(asset.usage.storage_bytes) : ""),
    },
    { key: "updated_at", header: t("common.modified"), width: 170, render: (asset) => new Date(asset.updated_at).toLocaleString() },
  ];
  const visibleKeys = resolveColumnKeys(columnDefs, savedColumns);
  const columns = visibleKeys.flatMap((key) => allColumns.filter((column) => column.key === key));

  return (
    <div className="grid-tab asset-grid">
      <PageHead
        title={t("layout.nav_assets")}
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
        <button type="button" className="ghost" title={t("assets.storage_hint")} onClick={() => setChooserOpen(true)}>
          <Icon name="view_column" aria-hidden /> {t("grid.columns")}
        </button>
        <button type="button" className="ghost" disabled={items.length === 0} onClick={exportPageCSV}>
          <Icon name="download" aria-hidden /> {t("common.export_csv_page")}
        </button>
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
        storageKey="assets"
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
          {t("common.page")} {page} / {pages}
        </span>
        <button type="button" className="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          {t("common.next")} <Icon name="keyboard_arrow_right" aria-hidden />
        </button>
        <span className="hint">{t("grid.edit_hint")}</span>
      </div>
      {menu && (
        <TreeContextMenu x={menu.x} y={menu.y} items={menuItems(menu.asset)} onClose={() => setMenu(null)} />
      )}
      {shareAsset && <ShareAssetDialog asset={shareAsset} onClose={() => setShareAsset(null)} />}
      {chooserOpen && (
        <ColumnChooserDialog
          defs={columnDefs}
          visible={visibleKeys}
          busy={chooserBusy}
          onSave={(keys) => void saveColumns(keys)}
          onReset={() => void resetColumns()}
          onClose={() => setChooserOpen(false)}
        />
      )}
    </div>
  );
}
