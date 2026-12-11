// Copy/cut/paste actions for the three trees: they run the backend
// copy/move endpoints, refresh the tree and report via toasts.
import { notifyTreeChanged } from "./SidebarSection";
import { useClipboardStore, type ClipboardKind } from "./clipboardStore";
import { moveDocument, copyDocument } from "../../api/documents";
import { moveAsset, copyAsset } from "../../api/assets";
import { moveObject, copyObject } from "../../api/endpoints";
import { pushErrorToast, useToastStore } from "../ui/toastStore";
import { t } from "../i18n";

export function copyToClipboard(kind: ClipboardKind, id: number, name: string): void {
  useClipboardStore.getState().set({ kind, id, name, mode: "copy" });
  useToastStore.getState().push(t("tree.copied", { name }), "success");
}

export function cutToClipboard(kind: ClipboardKind, id: number, name: string): void {
  useClipboardStore.getState().set({ kind, id, name, mode: "cut" });
  useToastStore.getState().push(t("tree.cut_done", { name }), "success");
}

export async function pasteFromClipboard(
  csrfToken: string,
  kind: ClipboardKind,
  targetParentId: number | null,
): Promise<void> {
  const entry = useClipboardStore.getState().entries[kind];
  if (!entry) {
    return;
  }
  try {
    if (entry.mode === "copy") {
      const result =
        entry.kind === "document"
          ? await copyDocument(csrfToken, entry.id, targetParentId)
          : entry.kind === "asset"
            ? await copyAsset(csrfToken, entry.id, targetParentId)
            : await copyObject(csrfToken, entry.id, targetParentId);
      useToastStore.getState().push(t("tree.pasted", { path: result.path }), "success");
    } else {
      if (entry.kind === "document") {
        await moveDocument(csrfToken, entry.id, targetParentId);
      } else if (entry.kind === "asset") {
        await moveAsset(csrfToken, entry.id, targetParentId);
      } else {
        await moveObject(csrfToken, entry.id, targetParentId);
      }
      useClipboardStore.getState().clear(entry.kind);
      useToastStore.getState().push(t("tree.moved_pasted", { name: entry.name }), "success");
    }
    notifyTreeChanged();
  } catch (err) {
    pushErrorToast(t("tree.paste_failed"), err instanceof Error ? err.message : String(err));
  }
}
