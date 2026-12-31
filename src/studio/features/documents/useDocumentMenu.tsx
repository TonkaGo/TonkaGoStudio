// The document context menu for overviews (folder view): the entries of
// the document navigation that make sense on an existing item — open,
// locate, copy/cut/paste, rename, publish state, lock, convert,
// dependencies, delete. Creating and home-site handling stay in the tree.
import { useState, type ReactNode } from "react";
import { openDocumentPage } from "../../documentPath";

import { convertDocument, deleteDocument, lockDocument, renameDocument, unpublishDocument, type Document } from "../../../api/documents";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { useSdkStore } from "../../sdk/sdkStore";
import { messageOf } from "../../shared/messages";
import { copyToClipboard, cutToClipboard, pasteFromClipboard } from "../../tree/clipboardActions";
import { useClipboardEntry } from "../../tree/clipboardStore";
import { locateInTree } from "../../tree/locate";
import { TreeContextMenu, notifyTreeChanged, type MenuItem } from "../../tree/SidebarSection";
import { uiAlert, uiConfirmDelete, uiPrompt } from "../../ui/dialogs";
import { useOpenTab } from "../../workspace/tabRoutes";

const CONVERT_KINDS = ["snippet", "email", "link", "document"] as const;

export function useDocumentMenu(onChanged: () => void): { open: (document: Document, x: number, y: number) => void; element: ReactNode } {
  const t = useT();
  const openTab = useOpenTab();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const moduleMenus = useSdkStore((state) => state.menus);
  const clipboard = useClipboardEntry("document");
  const [menu, setMenu] = useState<{ document: Document; x: number; y: number } | null>(null);

  const changed = () => {
    notifyTreeChanged();
    onChanged();
  };

  const attempt = async (action: () => Promise<unknown>, failTitle: string) => {
    try {
      await action();
      changed();
    } catch (err) {
      void uiAlert(messageOf(err), { title: failTitle });
    }
  };

  const rename = async (doc: Document) => {
    const key = await uiPrompt(t("tree.rename_prompt"), doc.key, { title: t("common.rename") });
    if (!key || key === doc.key) return;
    await attempt(() => renameDocument(csrfToken ?? "", doc.id, key), t("tree.rename_failed"));
  };

  const remove = async (doc: Document) => {
    const count = doc.child_count ?? 0;
    const message =
      count > 0
        ? t("tree.delete_confirm_with_children", { path: doc.path }) +
          "\n" +
          (count === 1 ? t("tree.delete_children_one") : t("tree.delete_children_many", { count }))
        : t("tree.delete_confirm", { path: doc.path });
    if (!(await uiConfirmDelete(message))) return;
    await attempt(() => deleteDocument(csrfToken ?? "", doc.id), t("tree.delete_failed"));
  };

  const kindLabel = (kind: string) =>
    kind === "document" ? t("tree.kind_page") : kind === "snippet" ? t("tree.kind_snippet") : kind === "email" ? t("tree.kind_email") : t("tree.kind_link");

  const itemsFor = (doc: Document): MenuItem[] => {
    const isFolder = doc.type === "folder";
    // The top page never moves and is never deleted, also without a lock.
    const fixed = doc.locked || doc.path === "/";
    const canPaste = clipboard != null && doc.type !== "link";
    // Same guards as the core: no folders, site roots, locked or published documents.
    const convertTargets = CONVERT_KINDS.filter((kind) => kind !== doc.type);
    const canConvert = !isFolder && doc.parent_id !== null && !doc.locked && !doc.published && convertTargets.length > 0;
    const items: MenuItem[] = [
      { label: t("common.edit"), icon: "edit", action: () => openTab({ kind: "document", title: doc.path, ref: doc.id }) },
      { label: t("elements.locate_in_tree"), icon: "account_tree", action: () => locateInTree("document", doc.id) },
    ];
    if (!isFolder) {
      items.push({ label: t("tree.open_new_window"), icon: "open_in_new", action: () => openDocumentPage(doc.path) });
    }
    items.push(
      { label: "", separator: true },
      { label: t("tree.copy"), icon: "content_copy", action: () => copyToClipboard("document", doc.id, doc.key || doc.path) },
      { label: t("tree.cut"), icon: "content_cut", disabled: fixed, action: () => cutToClipboard("document", doc.id, doc.key || doc.path) },
      {
        label: t("tree.paste"),
        icon: "content_paste",
        disabled: !canPaste || !isFolder && doc.type === "link",
        action: () => void pasteFromClipboard(csrfToken ?? "", "document", doc.id).then(changed),
      },
      { label: "", separator: true },
      { label: t("common.rename"), icon: "edit", disabled: doc.locked, action: () => void rename(doc) },
    );
    if (!isFolder && doc.published) {
      items.push({ label: t("tree.unpublish"), icon: "visibility_off", action: () => void attempt(() => unpublishDocument(csrfToken ?? "", doc.id), t("tree.unpublish_failed")) });
    }
    const lockLabel = doc.locked ? t("tree.unlock") : t("tree.lock");
    const lockIcon = doc.locked ? "lock_open" : "lock";
    const lock = (subtree: boolean) => void attempt(() => lockDocument(csrfToken ?? "", doc.id, !doc.locked, subtree), t("tree.lock_failed"));
    items.push(
      isFolder
        ? {
            label: lockLabel,
            icon: lockIcon,
            children: [
              { label: lockLabel, icon: lockIcon, action: () => lock(false) },
              { label: doc.locked ? t("tree.unlock_subtree") : t("tree.lock_subtree"), icon: "lock", action: () => lock(true) },
            ],
          }
        : { label: lockLabel, icon: lockIcon, action: () => lock(false) },
    );
    if (canConvert) {
      items.push({
        label: t("tree.convert_to"),
        icon: "repeat",
        children: convertTargets.map((kind) => ({
          label: kindLabel(kind),
          action: () => void attempt(() => convertDocument(csrfToken ?? "", doc.id, kind), t("tree.convert_failed")),
        })),
      });
    }
    items.push(
      { label: t("tree.show_links"), icon: "link", action: () => openTab({ kind: "document", title: doc.path, ref: doc.id, panel: "abhaengigkeiten" }) },
      { label: "", separator: true },
      { label: t("common.delete"), icon: "delete", danger: true, disabled: fixed, action: () => void remove(doc) },
    );
    for (const spec of moduleMenus) {
      if (spec.kind !== "document") continue;
      items.push({ label: spec.label, icon: spec.icon ?? "extension", action: () => spec.action({ id: doc.id, key: doc.key, path: doc.path, type: doc.type }) });
    }
    return items;
  };

  return {
    open: (document, x, y) => setMenu({ document, x, y }),
    element: menu ? <TreeContextMenu x={menu.x} y={menu.y} items={itemsFor(menu.document)} onClose={() => setMenu(null)} /> : null,
  };
}
