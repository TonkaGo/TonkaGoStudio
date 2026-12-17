// The asset context menu (same entries as in the asset navigation),
// shared by the folder overview and the asset grid: right click on a
// tile, list row or grid row opens it.
import { useState, type ReactNode } from "react";

import { assetContentURL, createAssetFolder, listAssetChildren, renameAsset, setAssetLocked, type Asset } from "../../../api/assets";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { useSdkStore } from "../../sdk/sdkStore";
import { deleteAssetWithForcePrompt } from "../../shared/deleteWithForce";
import { clearAssetThumbnailsWithFeedback, pickAndReplaceAsset, ShareAssetDialog } from "../../shared/assetActions";
import { messageOf } from "../../shared/messages";
import { pickUploadFiles, pickUploadFolder, uploadFilesTo } from "../../tree/AssetTree";
import { copyToClipboard, cutToClipboard, pasteFromClipboard } from "../../tree/clipboardActions";
import { useClipboardEntry } from "../../tree/clipboardStore";
import { locateInTree } from "../../tree/locate";
import { TreeContextMenu, notifyTreeChanged, type MenuItem } from "../../tree/SidebarSection";
import { uiAlert, uiConfirm, uiPrompt } from "../../ui/dialogs";
import { useOpenTab } from "../../workspace/tabRoutes";

/** `onChanged` runs after every change (refresh of the calling view). */
export function useAssetMenu(onChanged: () => void): { open: (asset: Asset, x: number, y: number) => void; element: ReactNode } {
  const t = useT();
  const openTab = useOpenTab();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const moduleMenus = useSdkStore((state) => state.menus);
  const clipboard = useClipboardEntry("asset");
  const [menu, setMenu] = useState<{ asset: Asset; x: number; y: number } | null>(null);
  const [shareAsset, setShareAsset] = useState<Asset | null>(null);

  const changed = () => {
    notifyTreeChanged();
    onChanged();
  };

  const rename = async (asset: Asset) => {
    const name = await uiPrompt(t("tree.new_name"), asset.filename, { title: t("common.rename") });
    if (!name || name === asset.filename) return;
    try {
      await renameAsset(csrfToken ?? "", asset.id, name);
      changed();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.rename_failed") });
    }
  };

  const lock = async (asset: Asset, locked: boolean, subtree: boolean) => {
    try {
      await setAssetLocked(csrfToken ?? "", asset.id, locked, subtree);
      changed();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.lock_failed") });
    }
  };

  const remove = async (asset: Asset) => {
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
    if (!(await uiConfirm(message, { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) return;
    try {
      await deleteAssetWithForcePrompt(csrfToken ?? "", asset.id);
      changed();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.delete_failed") });
    }
  };

  const addFolder = async (asset: Asset) => {
    const filename = await uiPrompt(t("tree.folder_name_prompt"), "", { title: t("tree.new_folder") });
    if (!filename) return;
    try {
      await createAssetFolder(csrfToken ?? "", filename, asset.id);
      changed();
    } catch (err) {
      void uiAlert(messageOf(err));
    }
  };

  const itemsFor = (asset: Asset): MenuItem[] => {
    const isFolder = asset.type === "folder";
    const lockLabel = asset.locked ? t("tree.unlock") : t("tree.lock");
    const lockIcon = asset.locked ? "lock_open" : "lock";
    const items: MenuItem[] = [
      { label: t("common.edit"), icon: "edit", action: () => openTab({ kind: "asset", title: asset.path || asset.filename, ref: asset.id }) },
      { label: t("elements.locate_in_tree"), icon: "account_tree", action: () => locateInTree("asset", asset.id) },
      { label: "", separator: true },
    ];
    if (isFolder) {
      items.push({
        label: t("common.create"),
        icon: "add",
        children: [
          { label: t("tree.new_folder"), icon: "create_new_folder", action: () => void addFolder(asset) },
          { label: t("tree.upload_files"), icon: "upload_file", action: () => void pickUploadFiles().then((files) => uploadFilesTo(files, asset.id, changed)) },
          { label: t("tree.upload_folder"), icon: "drive_folder_upload", action: () => void pickUploadFolder().then((files) => uploadFilesTo(files, asset.id, changed)) },
        ],
      });
    }
    items.push(
      { label: t("tree.copy"), icon: "content_copy", action: () => copyToClipboard("asset", asset.id, asset.filename || asset.path) },
      { label: t("tree.cut"), icon: "content_cut", disabled: asset.locked, action: () => cutToClipboard("asset", asset.id, asset.filename || asset.path) },
      {
        label: t("tree.paste"),
        icon: "content_paste",
        disabled: clipboard == null || !isFolder,
        action: () => void pasteFromClipboard(csrfToken ?? "", "asset", asset.id).then(changed),
      },
      { label: "", separator: true },
      { label: t("common.rename"), icon: "edit", disabled: asset.locked, action: () => void rename(asset) },
      isFolder
        ? {
            label: lockLabel,
            icon: lockIcon,
            children: [
              { label: lockLabel, icon: lockIcon, action: () => void lock(asset, !asset.locked, false) },
              { label: t("tree.lock_subtree"), icon: "lock", action: () => void lock(asset, true, true) },
              { label: t("tree.unlock_subtree"), icon: "lock_open", action: () => void lock(asset, false, true) },
            ],
          }
        : { label: lockLabel, icon: lockIcon, action: () => void lock(asset, !asset.locked, false) },
      { label: "", separator: true },
    );
    if (!isFolder) {
      items.push(
        { label: t("assets.upload_new_version"), icon: "upload", action: () => void pickAndReplaceAsset(asset).then((ok) => { if (ok) changed(); }) },
        { label: t("assets.download"), icon: "download", action: () => window.open(`${assetContentURL(asset.id)}?download=1`, "_blank", "noopener") },
      );
    }
    if (asset.type === "image" || asset.type === "video") {
      items.push({
        label: t("assets.clear_thumbnails"),
        icon: "refresh",
        action: () => void clearAssetThumbnailsWithFeedback(csrfToken ?? "", asset.id).then((ok) => { if (ok) changed(); }),
      });
    }
    items.push(
      { label: t("assets.share_via_notification"), icon: "send", action: () => setShareAsset(asset) },
      { label: "", separator: true },
      { label: t("common.delete"), icon: "delete", disabled: asset.locked, danger: true, action: () => void remove(asset) },
    );
    for (const spec of moduleMenus) {
      if (spec.kind !== "asset") continue;
      items.push({ label: spec.label, action: () => spec.action({ id: asset.id, key: asset.filename, path: asset.path, type: asset.type }) });
    }
    return items;
  };

  return {
    open: (asset, x, y) => setMenu({ asset, x, y }),
    element: (
      <>
        {menu && <TreeContextMenu x={menu.x} y={menu.y} items={itemsFor(menu.asset)} onClose={() => setMenu(null)} />}
        {shareAsset && <ShareAssetDialog asset={shareAsset} onClose={() => setShareAsset(null)} />}
      </>
    ),
  };
}
