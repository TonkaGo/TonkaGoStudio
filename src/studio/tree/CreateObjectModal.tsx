// Create-object flow for the object tree: a modal that names the new
// object and creates it below a parent, opening it right away so it can
// be filled in.
import { useT } from "../i18n";
import { useEffect, useState } from "react";

import * as api from "../../api/endpoints";
import type { Class } from "../../api/types";
import { useAuthStore } from "../auth/authStore";
import { notifyTreeChanged } from "./SidebarSection";
import { useOpenTab } from "../workspace/tabRoutes";
import { messageOf } from "../shared/messages";
import { Modal } from "../ui/Modal";
import { StudioInput } from "../ui/StudioFormElements";
import { StudioButton } from "../ui/StudioButton";

interface Props {
  parentID: number | null;
  // Path of the parent node, shown as a live preview of the new path.
  parentPath?: string;
  initialClassId?: number;
  // Class of the object that becomes the parent, to hint at automatic
  // tree inheritance when the picked class matches.
  parentClassId?: number;
  inheritParent?: boolean;
  // folder creates a folder instead of an object (chosen in the menu).
  folder?: boolean;
  onClose: () => void;
}

export function initialObjectClass(classes: Class[], initialClassId?: number): Class | null {
  if (initialClassId !== undefined) {
    return classes.find((classRow) => classRow.id === initialClassId) ?? null;
  }
  return classes[0] ?? null;
}

// CreateObjectModal names the new object and creates it below the
// parent, opening it right away. The class (or folder) comes from
// the context-menu entry (editor-style); the dialog only falls back
// to a class picker when opened without a decision (root-level entry).
export function CreateObjectModal({ parentID, parentPath, initialClassId, parentClassId, inheritParent = false, folder = false, onClose }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [classes, setClasses] = useState<Class[]>([]);
  const [selected, setSelected] = useState<Class | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const decided = inheritParent || folder || initialClassId !== undefined;

  useEffect(() => {
    void api.listClasses().then((rows) => {
      const sorted = [...rows].sort((a, b) => {
        const groupA = a.group_name ?? "";
        const groupB = b.group_name ?? "";
        if (groupA !== groupB) {
          return groupA.localeCompare(groupB);
        }
        return a.name.localeCompare(b.name);
      });
      setClasses(sorted);
      const initial = initialObjectClass(sorted, initialClassId);
      setSelected(initial);
      if (initialClassId !== undefined && !initial) {
        setError(t("objects.class_gone"));
      }
    }).catch((err) => setError(messageOf(err)));
  }, [initialClassId]);

  // Grouped view: group titles above their classes.
  const groups = new Map<string, Class[]>();
  for (const classRow of classes) {
    const group = classRow.group_name || t("objects.no_group");
    if (!groups.has(group)) {
      groups.set(group, []);
    }
    groups.get(group)!.push(classRow);
  }

 // editor-style tree inheritance: picking the parent object's class
  // makes the new child inherit automatically.
  const inheritsFromParent = !folder && selected != null && parentClassId !== undefined &&
    selected.id === parentClassId && selected.definition.allow_inheritance === true;

  const create = async () => {
    if (!key.trim() || (!selected && !folder && !inheritParent)) {
      setError(t("objects.type_key_required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await api.createObject(
        csrfToken ?? "",
        inheritParent
          ? { kind: "object", key: key.trim(), parent_id: parentID, inherit_parent: true }
          : folder
          ? { kind: "folder", key: key.trim(), parent_id: parentID }
          : { kind: "object", key: key.trim(), class: selected!.key || selected!.name, parent_id: parentID },
      );
      notifyTreeChanged();
      openTab({ kind: "object", title: created.path || key.trim(), ref: created.id });
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={inheritParent ? t("tree.create_inherited") : folder ? t("objects.type_folder") : selected ? selected.name : t("tree.create_object")} onClose={onClose} dismissOnBackdrop={false} className="modal-form" footer={
      <>
        <StudioButton onClick={onClose}>{t("common.cancel")}</StudioButton>
        <StudioButton variant="primary" disabled={busy || (!selected && !folder && !inheritParent)} onClick={() => void create()}>
          {t("tree.create_and_open")}
        </StudioButton>
      </>
    }>
        {!decided && <label className="field">
          <span>{t("objects.type_label")}</span>
          <div className="class-groups">
            {[...groups.entries()].map(([group, rows]) => (
              <div key={group} className="class-group">
                <div className="class-group-title">{group}</div>
                {rows.map((classRow) => (
                  <button
                    key={classRow.id}
                    type="button"
                    className={`class-option ${selected?.id === classRow.id ? "class-option-selected" : ""}`}
                    onClick={() => setSelected(classRow)}
                  >
                    {classRow.name}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </label>}
        {inheritsFromParent && (
          <p className="hint">{t("objects.inherits_hint")}</p>
        )}
        <label className="field">
          <span>{t("tree.name_key")}</span>
          <StudioInput
            autoFocus
            data-modal-autofocus
            value={key}
            onChange={(event) => setKey(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void create();
              }
            }}
            placeholder={t("objects.key_example")}
          />
        </label>
        {parentPath && key.trim() && (
          <p className="hint">{parentPath.endsWith("/") ? `${parentPath}${key.trim()}` : `${parentPath}/${key.trim()}`}</p>
        )}
        {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
