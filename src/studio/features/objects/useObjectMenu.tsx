// Context menu for objects in lists (object grid): the entries of the
// object navigation that make sense per row — open, locate, copy/cut,
// rename, delete and bundle menu entries. Lock state and creation stay
// in the tree (the grid rows carry no lock state).
import { useState, type ReactNode } from "react";

import { deleteObject, renameObject } from "../../../api/endpoints";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { useSdkStore } from "../../sdk/sdkStore";
import { messageOf } from "../../shared/messages";
import { copyToClipboard, cutToClipboard } from "../../tree/clipboardActions";
import { locateInTree } from "../../tree/locate";
import { TreeContextMenu, notifyTreeChanged, type MenuItem } from "../../tree/SidebarSection";
import { uiAlert, uiConfirm, uiPrompt } from "../../ui/dialogs";
import { useOpenTab } from "../../workspace/tabRoutes";

export interface MenuObject {
  id: number;
  key: string;
  path: string;
}

export function useObjectMenu(onChanged: () => void): { open: (object: MenuObject, x: number, y: number) => void; element: ReactNode } {
  const t = useT();
  const openTab = useOpenTab();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const moduleMenus = useSdkStore((state) => state.menus);
  const [menu, setMenu] = useState<{ object: MenuObject; x: number; y: number } | null>(null);

  const changed = () => {
    notifyTreeChanged();
    onChanged();
  };

  const rename = async (object: MenuObject) => {
    const key = await uiPrompt(t("tree.rename_prompt"), object.key, { title: t("common.rename") });
    if (!key || key === object.key) return;
    try {
      await renameObject(csrfToken ?? "", object.id, key);
      changed();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.rename_failed") });
    }
  };

  const remove = async (object: MenuObject) => {
    if (!(await uiConfirm(t("tree.delete_confirm", { path: object.path }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) return;
    try {
      await deleteObject(csrfToken ?? "", object.id);
      changed();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.delete_failed") });
    }
  };

  const itemsFor = (object: MenuObject): MenuItem[] => {
    const items: MenuItem[] = [
      { label: t("common.edit"), icon: "edit", action: () => openTab({ kind: "object", title: object.path, ref: object.id }) },
      { label: t("elements.locate_in_tree"), icon: "account_tree", action: () => locateInTree("object", object.id) },
      { label: "", separator: true },
      { label: t("tree.copy"), icon: "content_copy", action: () => copyToClipboard("object", object.id, object.key || object.path) },
      { label: t("tree.cut"), icon: "content_cut", action: () => cutToClipboard("object", object.id, object.key || object.path) },
      { label: "", separator: true },
      { label: t("common.rename"), icon: "edit", action: () => void rename(object) },
      { label: "", separator: true },
      { label: t("common.delete"), icon: "delete", danger: true, action: () => void remove(object) },
    ];
    for (const spec of moduleMenus) {
      if (spec.kind !== "object") continue;
      items.push({ label: spec.label, action: () => spec.action({ id: object.id, key: object.key, path: object.path, type: "object" }) });
    }
    return items;
  };

  return {
    open: (object, x, y) => setMenu({ object, x, y }),
    element: menu ? <TreeContextMenu x={menu.x} y={menu.y} items={itemsFor(menu.object)} onClose={() => setMenu(null)} /> : null,
  };
}
