// Asset tree in the assets sidebar: folders and files with lazy
// children, drag & drop upload with a progress modal, right-click
// context menu (rename, lock, delete) and refresh on tree changes.
import { t as translateText, useT } from "../i18n";
import { useCallback, useEffect, useState } from "react";

import { useAuthStore } from "../auth/authStore";
import {
  assetContentURL,
  createAssetFolder,
  listRootAssets,
  listAssetChildren,
  getAsset,
  uploadAsset,
  MAX_CHUNK_UPLOAD_BYTES,
  renameAsset,
  setAssetLocked,
  type Asset,
} from "../../api/assets";
import { SidebarSection, TreeContextMenu, notifyTreeChanged, useTreeRefresh, useSectionDirty, type MenuItem } from "./SidebarSection";
import { UploadPanel } from "./UploadPanel";
import { deleteAssetWithForcePrompt } from "../shared/deleteWithForce";
import { pickAndReplaceAsset, clearAssetThumbnailsWithFeedback, ShareAssetDialog } from "../shared/assetActions";
import { cutToClipboard, copyToClipboard, pasteFromClipboard } from "./clipboardActions";
import { useClipboardEntry } from "./clipboardStore";
import { useSidebarSearch } from "./sidebarSearch";
import { StudioPager } from "../ui/StudioPager";
import { TreeChildSearch, usePagedList, useTreePageSize } from "./treePager";
import { quickSearch, type QuickSearchHit } from "../../api/search";
import { useSdkStore } from "../sdk/sdkStore";
import { useOpenTab } from "../workspace/tabRoutes";
import { messageOf } from "../shared/messages";
import { uiAlert, uiConfirm, uiPrompt } from "../ui/dialogs";
import { Icon } from "../ui/Icon";
import { useLocateBranch, useLocateTarget } from "./useTreeLocate";
import { takePendingLocate } from "./locate";
import { useAssetHoverPreview } from "./AssetHoverPreview";

// pickUploadFiles opens a native file picker (multiple files) and
// resolves with the selected files.
export function pickUploadFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.style.display = "none";
    const onChange = () => {
      const files = Array.from(input.files ?? []);
      window.setTimeout(() => {
        input.remove();
        resolve(files);
      }, 0);
    };
    input.addEventListener("change", onChange, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

// filesFromDataTransfer expands a drop payload to plain files with
// folder-relative paths: a dropped folder arrives only as top-level
// files in dataTransfer.files, so walk its entries recursively
// (webkitGetAsEntry) and name each file by its entry path.
async function filesFromDataTransfer(dataTransfer: DataTransfer): Promise<Array<File & { webkitRelativePath: string }>> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => entry !== null && entry !== undefined);
  if (entries.length === 0) {
    return Array.from(dataTransfer.files ?? []) as Array<File & { webkitRelativePath: string }>;
  }
  const files: Array<File & { webkitRelativePath: string }> = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File | null>((resolve) => {
        (entry as FileSystemFileEntry).file((result) => resolve(result), () => resolve(null));
      });
      if (file) {
        const relative = prefix ? `${prefix}/${file.name}` : file.name;
        Object.defineProperty(file, "webkitRelativePath", { value: relative, configurable: true });
        files.push(file as File & { webkitRelativePath: string });
      }
      return;
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const children = await new Promise<FileSystemEntry[]>((resolve) => {
        const all: FileSystemEntry[] = [];
        const readBatch = () => reader.readEntries((batch) => {
          if (batch.length === 0) {
            resolve(all);
            return;
          }
          all.push(...batch);
          readBatch();
        }, () => resolve(all));
        readBatch();
      });
      for (const child of children) {
        await walk(child, prefix ? `${prefix}/${entry.name}` : entry.name);
      }
    }
  };
  for (const entry of entries) {
    await walk(entry, "");
  }
  return files;
}

// pickUploadFolder opens a native folder picker (webkitdirectory); the
// selected folder arrives as individual files with their relative path
// in webkitRelativePath.
export function pickUploadFolder(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    (input as HTMLInputElement & { webkitdirectory?: boolean }).webkitdirectory = true;
    input.multiple = true;
    input.style.display = "none";
    const onChange = () => {
      const files = Array.from(input.files ?? []);
      window.setTimeout(() => {
        input.remove();
        resolve(files);
      }, 0);
    };
    input.addEventListener("change", onChange, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

// uploadFilesTo uploads a list of files sequentially into the target
// folder (parentId null = root), reporting progress through the shared
// upload events. Entries are keyed by index so duplicate filenames
// (common with folder uploads) stay distinct. Files picked from a
// folder (webkitRelativePath) recreate their subfolders on the server
// like the file manager on the PC does. Oversized files are rejected
// client-side with a clear message.
export async function uploadFilesTo(
  files: FileList | File[] | null,
  parentId: number | null,
  done: () => void,
) {
  if (!files) {
    return;
  }
  const list = Array.from(files);
  if (list.length === 0) {
    return;
  }
  const csrfToken = useAuthStore.getState().csrfToken ?? "";
  // Cache of created subfolders per relative directory path.
  const folderCache = new Map<string, number | null>();
  const ensureSubFolder = async (relativeDir: string): Promise<number | null> => {
    if (folderCache.has(relativeDir)) {
      return folderCache.get(relativeDir) ?? null;
    }
    let current: number | null = parentId;
    const segments = relativeDir.split("/").filter((segment) => segment !== "");
    for (let index = 0; index < segments.length; index++) {
      const segment = segments[index];
      const prefix = segments.slice(0, index + 1).join("/");
      if (folderCache.has(prefix)) {
        current = folderCache.get(prefix) ?? null;
        continue;
      }
      const findExisting = async (): Promise<Asset | undefined> => {
        // Root children come from the root list: parent_id=0 is not
        // a valid query (the backend rejects IDs < 1), so searching
        // there always missed existing root folders and re-creating
        // them failed with a duplicate error.
        const siblings = current === null
          ? await listRootAssets().catch(() => [] as Asset[])
          : await listAssetChildren(current).catch(() => [] as Asset[]);
        return siblings.find((child) => child.type === "folder" && child.filename === segment);
      };
      let match = await findExisting();
      if (!match) {
        try {
          const created = await createAssetFolder(csrfToken, segment, current);
          current = created.id;
        } catch {
          // A parallel file (or a just-finished sibling) may have
          // created the folder first: look it up instead of failing
          // the whole queue with a duplicate-key error.
          match = await findExisting();
          if (!match) throw new Error(`Ordner „${segment}“ konnte nicht angelegt werden.`);
          current = match.id;
        }
      } else {
        current = match.id;
      }
      folderCache.set(prefix, current);
    }
    folderCache.set(relativeDir, current);
    return current;
  };
  // Cancellation: the upload panel/modal dispatches
  // tonkago:upload-cancel; the controller aborts the in-flight
  // request (direct or chunked — staged chunks are discarded
  // server-side) and stops the queue without leftovers.
  const controller = new AbortController();
  const onCancel = () => controller.abort();
  window.addEventListener("tonkago:upload-cancel", onCancel);
  window.dispatchEvent(
    new CustomEvent("tonkago:upload-start", {
      detail: { files: list.map((file, index) => `${index + 1}. ${file.webkitRelativePath || file.name}`) },
    }),
  );
  try {
    for (let index = 0; index < list.length; index++) {
      const file = list[index];
      const label = file.webkitRelativePath || file.name;
      if (controller.signal.aborted) {
        window.dispatchEvent(
          new CustomEvent("tonkago:upload-progress", {
            detail: { file: label, index, total: list.length, status: "error", message: translateText("assets.upload_cancelled") },
          }),
        );
        break;
      }
      if (file.size > MAX_CHUNK_UPLOAD_BYTES) {
        window.dispatchEvent(
          new CustomEvent("tonkago:upload-progress", {
            detail: {
              file: label,
              index,
              total: list.length,
              status: "error",
              message: translateText("assets.file_too_large", { size: (file.size / (1024 * 1024)).toFixed(1), max: MAX_CHUNK_UPLOAD_BYTES / (1024 * 1024) }),
            },
          }),
        );
        continue;
      }
      try {
        // Folder uploads (webkitRelativePath) recreate the subfolder
        // structure below the target folder, like the PC file manager.
        const relativeDir = file.webkitRelativePath.includes("/")
          ? file.webkitRelativePath.slice(0, file.webkitRelativePath.lastIndexOf("/"))
          : "";
        const target = relativeDir ? await ensureSubFolder(relativeDir) : parentId;
        await uploadAsset(csrfToken, target, file, (fraction) => {
          window.dispatchEvent(
            new CustomEvent("tonkago:upload-progress", {
              detail: { file: label, index, total: list.length, status: "uploading", progress: fraction },
            }),
          );
        }, controller.signal);
        window.dispatchEvent(
          new CustomEvent("tonkago:upload-progress", {
            detail: { file: label, index, total: list.length, status: "done" },
          }),
        );
        // Show the new file in the navigation right away instead of
        // only after the whole queue finished.
        notifyTreeChanged();
        done();
      } catch (err) {
        const aborted = controller.signal.aborted || (err instanceof Error && err.name === "AbortError");
        window.dispatchEvent(
          new CustomEvent("tonkago:upload-progress", {
            detail: {
              file: label,
              index,
              total: list.length,
              status: "error",
              message: aborted
                ? "Upload abgebrochen"
                : err instanceof Error && err.message ? err.message : "Upload fehlgeschlagen (Netzwerkfehler?)",
            },
          }),
        );
        if (aborted) {
          break;
        }
      }
    }
  } finally {
    window.removeEventListener("tonkago:upload-cancel", onCancel);
    window.dispatchEvent(
      new CustomEvent("tonkago:upload-finished", { detail: { cancelled: controller.signal.aborted } }),
    );
    done();
  }
}

// Default display order: folders first, then the stored free
// drag & drop position (sort_index), then name. Once the user
// drags, sort_index carries the full intended order within each
// group (folders/files stay grouped by default but can be placed
// freely via the stored indices the reorder writes).
function foldersFirst(list: Asset[]): Asset[] {
  return [...list].sort((a, b) => {
    const af = a.type === "folder" ? 0 : 1;
    const bf = b.type === "folder" ? 0 : 1;
    if (af !== bf) return af - bf;
    const ai = a.sort_index ?? 0;
    const bi = b.sort_index ?? 0;
    if (ai !== bi) return ai - bi;
    return a.filename.localeCompare(b.filename);
  });
}

interface AssetNodeProps {
  asset: Asset;
  onReload: () => void;
  expandedPath?: number[];
  focusAssetId?: number | null;
  onLocateHandled: () => void;
  // Parent folder id (null = root) for sibling drag sorting.
  parentId?: number | null;
  // All siblings in display order (folders first) for reorder drops;
  // the parent node passes its sorted children down.
  siblings?: Asset[];
  onReorder?: (parentId: number | null, ids: number[]) => void;
}

function AssetNode({ asset, onReload, expandedPath, focusAssetId, onLocateHandled, parentId = null, siblings, onReorder }: AssetNodeProps) {
  const t = useT();
  const [children, setChildren] = useState<Asset[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const pageSize = useTreePageSize();
  const [childQuery, setChildQuery] = useState("");
  const orderedChildren = children ? foldersFirst(children) : [];
  const pagedChildren = usePagedList(orderedChildren, childQuery, pageSize, (item) => item.filename);
  const nodeRef = useLocateTarget(focusAssetId === asset.id, expandedPath, onLocateHandled);
  const openTab = useOpenTab();
  const moduleMenus = useSdkStore((state) => state.menus);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const clipboard = useClipboardEntry("asset");
  const canPasteHere = clipboard != null && asset.type === "folder";
  const hoverPreview = useAssetHoverPreview(asset);

  const toggle = () => {
    if (!expanded && children === null) {
      void listAssetChildren(asset.id).then(setChildren);
    }
    setExpanded(!expanded);
  };

  const reload = useCallback(() => {
    if (expanded) {
      void listAssetChildren(asset.id).then(setChildren);
    }
    onReload();
  }, [expanded, asset.id, onReload]);

  useEffect(reload, [reload]);

  const pathIndex = expandedPath?.indexOf(asset.id) ?? -1;
  const nextId = pathIndex >= 0 ? expandedPath?.[pathIndex + 1] : undefined;
  useLocateBranch(nextId, orderedChildren, pageSize, childQuery, setExpanded, setChildQuery, pagedChildren.setPage);

  const uploadFiles = async (files: FileList | File[] | null) => {
    await uploadFilesTo(files, asset.id, reload);
  };

  const rename = async () => {
    const newFilename = await uiPrompt(t("tree.new_name"), asset.filename, { title: t("common.rename") });
    if (!newFilename || newFilename === asset.filename) {
      return;
    }
    try {
      await renameAsset(csrfToken ?? "", asset.id, newFilename);
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.rename_failed") });
      return;
    }
    notifyTreeChanged();
  };

  // Write protection: a locked asset refuses edits, renames, moves and
  // deletion; on folders the lock can be passed on to everything below.
  const toggleLock = async (locked: boolean, subtree: boolean) => {
    try {
      await setAssetLocked(csrfToken ?? "", asset.id, locked, subtree);
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.lock_failed") });
      return;
    }
    notifyTreeChanged();
    onReload();
  };

  const remove = async () => {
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
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : t("tree.delete_failed"), { title: t("tree.delete_failed") });
    }
  };

  const addFolder = async () => {
    const filename = await uiPrompt(t("tree.folder_name_prompt"), "", { title: t("tree.new_folder") });
    if (!filename) {
      return;
    }
    await createAssetFolder(csrfToken ?? "", filename, asset.id);
    notifyTreeChanged();
  };

  const items: MenuItem[] = [];
  if (asset.type === "folder") {
    items.push(
      { label: t("common.create"), icon: "add", children: [
        { label: t("tree.new_folder"), icon: "create_new_folder", action: () => void addFolder() },
        { label: t("tree.upload_files"), icon: "upload_file", action: () => void pickUploadFiles().then(uploadFiles) },
        { label: t("tree.upload_folder"), icon: "drive_folder_upload", action: () => void pickUploadFolder().then(uploadFiles) },
      ] },
    );
  }
  items.push(
    { label: t("tree.copy"), icon: "content_copy", action: () => copyToClipboard("asset", asset.id, asset.filename || asset.path) },
    { label: t("tree.cut"), icon: "content_cut", disabled: asset.locked, action: () => cutToClipboard("asset", asset.id, asset.filename || asset.path) },
    {
      label: t("tree.paste"),
      icon: "content_paste",
      disabled: !canPasteHere,
      action: () => void pasteFromClipboard(csrfToken ?? "", "asset", asset.id),
    },
    { label: "", separator: true },
    { label: t("common.rename"), icon: "edit", disabled: asset.locked, action: () => void rename() },
    asset.type === "folder"
      ? {
          label: asset.locked ? t("tree.unlock") : t("tree.lock"),
          icon: asset.locked ? "lock_open" : "lock",
          children: [
            {
              label: asset.locked ? t("tree.unlock") : t("tree.lock"),
              icon: asset.locked ? "lock_open" : "lock",
              action: () => void toggleLock(!asset.locked, false),
            },
            { label: t("tree.lock_subtree"), icon: "lock", action: () => void toggleLock(true, true) },
            { label: t("tree.unlock_subtree"), icon: "lock_open", action: () => void toggleLock(false, true) },
          ],
        } as MenuItem
      : {
          label: asset.locked ? t("tree.unlock") : t("tree.lock"),
          icon: asset.locked ? "lock_open" : "lock",
          action: () => void toggleLock(!asset.locked, false),
        },
    { label: "", separator: true },
    ...(asset.type !== "folder"
      ? ([
          {
            label: t("assets.upload_new_version"),
            icon: "upload",
            action: () => void pickAndReplaceAsset(asset).then((ok) => {
              if (ok) {
                notifyTreeChanged();
                reload();
              }
            }),
          },
          {
            label: t("assets.download"),
            icon: "download",
            action: () => window.open(`${assetContentURL(asset.id)}?download=1`, "_blank", "noopener"),
          },
        ] as MenuItem[])
      : []),
    ...(asset.type === "image" || asset.type === "video"
      ? ([
          {
            label: t("assets.clear_thumbnails"),
            icon: "refresh",
            action: () => void clearAssetThumbnailsWithFeedback(csrfToken ?? "", asset.id).then((ok) => {
              if (ok) {
                notifyTreeChanged();
              }
            }),
          },
        ] as MenuItem[])
      : []),
    {
      label: t("assets.share_via_notification"),
      icon: "send",
      action: () => setShareOpen(true),
    },
    { label: "", separator: true },
    { label: t("common.delete"), icon: "delete", disabled: asset.locked, action: () => void remove(), danger: true },
  );
  // Native studio module menu items (bundle registrations via the SDK).
  for (const spec of moduleMenus) {
    if (spec.kind !== "asset") {
      continue;
    }
    items.push({
      label: spec.label,
      action: () => spec.action({ id: asset.id, key: asset.filename, path: asset.path, type: asset.type }),
    });
  }

  const dropMove = async (sourceId: number) => {
    if (sourceId === asset.id) {
      return;
    }
    // Dropping onto a folder moves into it; dropping onto a file
    // sorts within the shared parent (gallery order).
    if (asset.type === "folder") {
      try {
        const { moveAsset } = await import("../../api/assets");
        await moveAsset(csrfToken ?? "", sourceId, asset.id);
        notifyTreeChanged();
      } catch (err) {
        void uiAlert(err instanceof Error ? err.message : t("tree.move_failed"), { title: t("tree.move_failed") });
      }
      return;
    }
    const source = siblings?.find((item) => item.id === sourceId);
    if (!source || !siblings || !onReorder) {
      return;
    }
    // Free drag & drop sorting: the dragged item takes the target's
    // place in the full sibling list. The server stores the result
    // as sort_index 0..n (folders still group first by default, but
    // the dragged order is the source of truth within the list).
    const ordered = foldersFirst(siblings);
    const without = ordered.filter((item) => item.id !== sourceId);
    const targetIndex = without.findIndex((item) => item.id === asset.id);
    const insertion = [...without];
    insertion.splice(targetIndex >= 0 ? targetIndex : without.length, 0, source);
    const nextOrder = insertion.map((item) => item.id);
    void onReorder(parentId, nextOrder);
  };

  return (
    <li
      ref={nodeRef}
      className={focusAssetId === asset.id ? "tree-locate-target" : undefined}
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragOver(false);
        const objectSource = Number(event.dataTransfer.getData("text/tonkago-asset"));
        if (objectSource) {
          void dropMove(objectSource);
          return;
        }
        void filesFromDataTransfer(event.dataTransfer).then((files) => uploadFiles(files.length > 0 ? files : event.dataTransfer.files));
      }}
    >
      <div className={`tree-row ${dragOver ? "tree-drag-over" : ""}`}>
        {(asset.child_count ?? 0) > 0 || (expanded && children !== null && children.length > 0) ? (
          <button type="button" className="tree-toggle" onClick={toggle} aria-expanded={expanded} aria-label={`${asset.filename} ${expanded ? t("tree.collapse") : t("tree.expand")}`}>
            <Icon name={expanded ? "expand_more" : "chevron_right"} aria-hidden />
          </button>
        ) : <span className="tree-toggle" aria-hidden="true" />}
        <button
          type="button"
          draggable={!asset.locked}
          {...hoverPreview.handlers}
          onDragStart={(event) => {
            hoverPreview.hide();
            event.dataTransfer.setData("text/tonkago-asset", String(asset.id));
            event.dataTransfer.setData("text/tonkago-asset-mime", asset.mime_type ?? "");
            event.dataTransfer.effectAllowed = "copyMove";
          }}
          className={`tree-label ${asset.locked ? "tree-locked" : ""}`}
          title={asset.path || asset.filename}
          onClick={() => openTab({ kind: "asset", title: asset.path, ref: asset.id })}
          onContextMenu={(event) => {
            event.preventDefault();
            hoverPreview.hide();
            setMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          {hoverPreview.preview}
          <Icon name={asset.type === "folder" ? "folder" : "image"} /> <span className="tree-node-name">{asset.filename}</span>
          {asset.locked && <span className="tree-lock-icon" title={t("tree.locked")}><Icon name="lock" /></span>}
        </button>
        <button
          type="button"
          className="tree-row-more"
          aria-label={t("common.actions")}
          onClick={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            setMenu({ x: rect.left, y: rect.bottom });
          }}
        >
          <Icon name="more_vert" aria-hidden />
        </button>
      </div>
      {expanded && children !== null && (
        <>
          {(pagedChildren.pages > 1 || childQuery !== "") && (
            <TreeChildSearch name={asset.filename} value={childQuery} onChange={setChildQuery} />
          )}
          <ul>
            {pagedChildren.visible.map((child) => (
              <AssetNode
                key={child.id}
                asset={child}
                onReload={onReload}
                expandedPath={expandedPath}
                focusAssetId={focusAssetId}
                onLocateHandled={onLocateHandled}
                parentId={asset.id}
                siblings={children ? foldersFirst(children) : undefined}
                onReorder={async (pid, ids) => {
                  try {
                    const { reorderAssets } = await import("../../api/assets");
                    await reorderAssets(csrfToken ?? "", pid, ids);
                    reload();
                  } catch (err) {
                    void uiAlert(err instanceof Error ? err.message : t("tree.move_failed"), { title: t("tree.move_failed") });
                  }
                }}
              />
            ))}
          </ul>
          <StudioPager variant="tree" page={pagedChildren.page} pages={pagedChildren.pages} onPage={pagedChildren.setPage} />
        </>
      )}
      {menu && <TreeContextMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} />}
      {shareOpen && <ShareAssetDialog asset={asset} onClose={() => setShareOpen(false)} />}
    </li>
  );
}

export function AssetTree() {
  const t = useT();
  const openTab = useOpenTab();
  const query = useSidebarSearch((state) => state.query);
  const pageSize = useTreePageSize();
  const [roots, setRoots] = useState<Asset[]>([]);
  const [locatePath, setLocatePath] = useState<number[]>([]);
  const focusAssetId = locatePath.at(-1);
  const onLocateHandled = useCallback(() => setLocatePath([]), []);
  const [results, setResults] = useState<QuickSearchHit[] | null>(null);
  const pagedHits = usePagedList(results ?? [], "", pageSize);
  const assetsDirty = useSectionDirty(["asset"]);

  const load = useCallback(() => {
    void listRootAssets().then(setRoots);
  }, []);

  useEffect(load, [load]);
  useTreeRefresh(load);

  // The shared sidebar search field lists flat asset hits (quick
  // search over all assets the caller may view).
  useEffect(() => {
    if (query.trim() === "") {
      setResults(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void quickSearch(query.trim(), 50)
        .then((hits) => cancelled || setResults(hits.filter((hit) => hit.kind === "asset")))
        .catch(() => { if (!cancelled) setResults(null); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query]);

  useEffect(() => {
    const locate = (event: Event) => {
      takePendingLocate("asset");
      const id = (event as CustomEvent<{ id?: unknown }>).detail?.id;
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return;
      void (async () => {
        try {
          const path: number[] = [];
          let current: Asset | null = await getAsset(id);
          while (current) {
            path.unshift(current.id);
            current = current.parent_id === null ? null : await getAsset(current.parent_id);
          }
          setLocatePath(path);
        } catch (error) {
          void uiAlert(error instanceof Error ? error.message : t("tree.asset_not_found"), { title: t("tree.asset_not_found_title") });
        }
      })();
    };
    window.addEventListener("tonkago:locate-asset", locate);
    // A request made while this tree was not mounted (other section
    // open) waits in tree/locate and is handled now.
    const waiting = takePendingLocate("asset");
    if (waiting !== null) locate(new CustomEvent("tonkago:locate-asset", { detail: { id: waiting } }));
    return () => window.removeEventListener("tonkago:locate-asset", locate);
  }, []);

  const uploadFiles = async (files: FileList | File[] | null) => {
    await uploadFilesTo(files, null, load);
  };

  return (
    <div
      className="tree"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        void filesFromDataTransfer(event.dataTransfer).then((files) => {
          if (files.length > 0) void uploadFiles(files);
        });
      }}
    >
      {results ? (
        <>
          <ul>
            {pagedHits.visible.map((hit) => (
              <li key={hit.id}>
                <button
                  type="button"
                  className="tree-label"
                  onClick={() => openTab({ kind: "asset", title: hit.path, ref: hit.id })}
                >
                  <Icon name="image" /> {hit.path}
                </button>
              </li>
            ))}
            {results.length === 0 && <li className="tree-empty">{t("tree.no_hits")}</li>}
          </ul>
          <StudioPager variant="tree" page={pagedHits.page} pages={pagedHits.pages} onPage={pagedHits.setPage} />
        </>
      ) : (
        <SidebarSection title={t("tree.assets_section")} dirty={assetsDirty}>
          <UploadPanel />
          <ul>
            <AssetMainNode onReload={load} onUpload={uploadFiles} />
            {foldersFirst(roots).map((asset) => (
              <AssetNode
                key={asset.id}
                asset={asset}
                onReload={load}
                expandedPath={locatePath}
                focusAssetId={focusAssetId}
                onLocateHandled={onLocateHandled}
                parentId={null}
                siblings={foldersFirst(roots)}
                onReorder={async (pid, ids) => {
                  try {
                    const { reorderAssets } = await import("../../api/assets");
                    await reorderAssets(useAuthStore.getState().csrfToken ?? "", pid, ids);
                    load();
                  } catch (err) {
                    void uiAlert(err instanceof Error ? err.message : t("tree.move_failed"), { title: t("tree.move_failed") });
                  }
                }}
              />
            ))}
            {roots.length === 0 && <li className="tree-empty">{t("tree.no_assets")}</li>}
          </ul>
        </SidebarSection>
      )}
    </div>
  );
}

// AssetMainNode is the virtual top node (ID 0) of the asset tree: it is
// not movable, accepts file uploads and folder drops (→ root level),
// offers "Neuer Ordner"/upload via right-click and opens the asset
// grid on click.
function AssetMainNode({ onReload, onUpload }: { onReload: () => void; onUpload: (files: FileList | File[] | null) => Promise<void> }) {
  const t = useT();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const clipboard = useClipboardEntry("asset");

  const addRootFolder = async () => {
    const filename = await uiPrompt(t("tree.folder_name_prompt"), "", { title: t("tree.new_folder") });
    if (!filename) {
      return;
    }
    await createAssetFolder(csrfToken ?? "", filename, null);
    notifyTreeChanged();
  };

  const moveToRoot = async (sourceID: number) => {
    try {
      const { moveAsset } = await import("../../api/assets");
      await moveAsset(csrfToken ?? "", sourceID, null);
      notifyTreeChanged();
      onReload();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : t("tree.move_failed"), { title: t("tree.move_failed") });
    }
  };

  return (
    <li
      className="tree-main-node"
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragOver(false);
        const sourceID = Number(event.dataTransfer.getData("text/tonkago-asset"));
        if (sourceID) {
          void moveToRoot(sourceID);
          return;
        }
        void filesFromDataTransfer(event.dataTransfer).then((files) => onUpload(files.length > 0 ? files : event.dataTransfer.files));
      }}
    >
      <div className={`tree-row ${dragOver ? "tree-drag-over" : ""}`}>
        <button
          type="button"
          draggable={false}
          className="tree-label tree-main-label"
          onClick={() => openTab({ kind: "asset-grid", title: "Assets", ref: 0 })}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          <Icon name="inventory_2" /> <span className="tree-node-name">Assets</span>
        </button>
      </div>
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            { label: t("tree.new_folder"), action: () => void addRootFolder() },
            { label: t("tree.upload_files"), action: () => void pickUploadFiles().then(onUpload) },
            { label: t("tree.upload_folder"), action: () => void pickUploadFolder().then(onUpload) },
            { label: "", separator: true },
            {
              label: t("tree.paste"),
              icon: "content_paste",
              disabled: clipboard == null,
              action: () => void pasteFromClipboard(csrfToken ?? "", "asset", null),
            },
            { label: "", separator: true },
            { label: t("tree.open_asset_grid"), action: () => openTab({ kind: "asset-grid", title: "Assets", ref: 0 }) },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </li>
  );
}
