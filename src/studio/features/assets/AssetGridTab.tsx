// Asset grid tab (editor-style): table of all assets recursively with
// search, type filter, sortable columns, pagination, row selection and
// batch actions (CSV export, delete). A row click opens the asset tab.
import { useT } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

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
import { Icon } from "../../ui/Icon";
import { uiAlert, uiConfirm, uiPrompt } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { TreeContextMenu, notifyTreeChanged, type MenuItem } from "../../tree/SidebarSection";
import { cutToClipboard, copyToClipboard, pasteFromClipboard } from "../../tree/clipboardActions";
import { useClipboardEntry } from "../../tree/clipboardStore";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";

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

export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}

type SortColumn = "" | "filename" | "size" | "updated";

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
  const [sort, setSort] = useState<SortColumn>("");
  const [dir, setDir] = useState<"asc" | "desc">("asc");

  const [selected, setSelected] = useState<Set<number>>(new Set());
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
    try {
      const result = await assetGrid({
        q: query.trim() || undefined,
        type: typeFilter || undefined,
        sort: sort || undefined,
        dir: sort ? dir : undefined,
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
    }
  }, [query, typeFilter, sort, dir, page]);

  useEffect(() => {
    void load();
  }, [load]);

  // toggleSort flips the direction on the second click.
  const toggleSort = (column: SortColumn) => {
    if (sort === column) {
      setDir(dir === "asc" ? "desc" : "asc");
    } else {
      setSort(column);
      setDir("asc");
    }
  };

  const sortIndicator = (column: SortColumn) => {
    const active = sort === column;
    const label = !active ? "Nicht sortiert" : dir === "asc" ? "Aufsteigend" : "Absteigend";
    return <span role="img" aria-label={label}><Icon name={!active ? "unfold_more" : dir === "asc" ? "arrow_upward" : "arrow_downward"} aria-hidden /></span>;
  };

  // toggleRow flips one row's selection.
  const toggleRow = (id: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allSelected = items.length > 0 && items.every((asset) => selected.has(asset.id));
  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((asset) => asset.id)));
    }
  };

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
    const ids = [...selected];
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
    document.dispatchEvent(new CustomEvent("tonkago:show-section", { detail: { section: "assets" } }));
    window.setTimeout(() => {
      document.dispatchEvent(new CustomEvent("tonkago:locate-asset", { detail: { id: asset.id } }));
    }, 60);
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

  return (
    <div className="grid-tab">
      <h2>Assets</h2>
      <div className="grid-toolbar">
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
        <StudioSelect
          value={typeFilter}
          options={typeFilters.map((filter) => ({ value: filter.value, label: filter.label }))}
          onChange={(value) => {
            setPage(1);
            setTypeFilter(value);
          }}
        />
        <span className="grid-total">{total} Assets</span>
        <span className="grid-spacer" />
        <button type="button" disabled={items.length === 0} onClick={exportPageCSV}>
          {t("common.export_csv_page")}
        </button>
        <button type="button" disabled={selected.size === 0 || batchBusy} onClick={() => void batchDelete()}>
          {batchBusy ? batchProgress ?? t("common.delete_busy") : t("common.delete_count", { count: selected.size })}
        </button>
      </div>
      <table className="grid-table">
        <thead>
          <tr>
            <th>
              <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={t("common.select_all")} />
            </th>
            <th />
            <th>ID</th>
            <th>
              <button type="button" onClick={() => toggleSort("filename")}>
                {t("common.name")} {sortIndicator("filename")}
              </button>
            </th>
            <th>{t("common.type")}</th>
            <th>
              <button type="button" onClick={() => toggleSort("size")}>
                {t("assets.size")} {sortIndicator("size")}
              </button>
            </th>
            <th>
              <button type="button" onClick={() => toggleSort("updated")}>
                {t("common.modified")} {sortIndicator("updated")}
              </button>
            </th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((asset) => (
            <tr
              key={asset.id}
              className={selected.has(asset.id) ? "grid-row-selected" : ""}
              onClick={() => openTab({ kind: "asset", title: asset.path || asset.filename, ref: asset.id })}
              onContextMenu={(event) => {
                event.preventDefault();
                if (!selected.has(asset.id)) {
                  setSelected(new Set([asset.id]));
                }
                setMenu({ asset, x: event.clientX, y: event.clientY });
              }}
            >
              <td onClick={(event) => event.stopPropagation()}>
                <input type="checkbox" checked={selected.has(asset.id)} onChange={() => toggleRow(asset.id)} aria-label={t("assets.select_row", { filename: asset.filename })} />
              </td>
              <td className="grid-thumb">
                {asset.type === "folder" ? (
                  <FolderPreview folderID={asset.id} label={asset.filename} videoPosterConfig={videoPosterConfig} />
                ) : asset.type === "video" && videoPosterConfig ? (
                  <VideoAssetThumb assetID={asset.id} configName={videoPosterConfig} label={asset.filename} />
                ) : (
                  <AssetThumb src={thumbnailURL(asset)} icon={asset.type === "video" ? "movie" : asset.type === "document" ? "description" : "image"} label={asset.filename} />
                )}
              </td>
              <td>{asset.id}</td>
              <td>{asset.filename}</td>
              <td>{asset.type}</td>
              <td>{formatSize(asset.size_bytes)}</td>
              <td>{new Date(asset.updated_at).toLocaleString()}</td>
              <td className="grid-actions">
                <button
                  type="button"
                  className="grid-more-button"
                  aria-label={t("common.actions")}
                  onClick={(event) => {
                    event.stopPropagation();
                    const rect = event.currentTarget.getBoundingClientRect();
                    if (!selected.has(asset.id)) {
                      setSelected(new Set([asset.id]));
                    }
                    setMenu({ asset, x: rect.left, y: rect.bottom });
                  }}
                >
                  <Icon name="more_vert" aria-hidden />
                </button>
              </td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={8} className="grid-empty">
                {t("assets.none_found")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="grid-pagination">
        <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <Icon name="keyboard_arrow_left" aria-hidden /> {t("common.back")}
        </button>
        <span>
          {t("common.page")} {page} / {pages}
        </span>
        <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          {t("common.next")} <Icon name="keyboard_arrow_right" aria-hidden />
        </button>
      </div>
      {menu && (
        <TreeContextMenu x={menu.x} y={menu.y} items={menuItems(menu.asset)} onClose={() => setMenu(null)} />
      )}
      {shareAsset && <ShareAssetDialog asset={shareAsset} onClose={() => setShareAsset(null)} />}
    </div>
  );
}
