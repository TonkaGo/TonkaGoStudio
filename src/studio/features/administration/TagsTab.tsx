import { StudioButton } from "../../ui/StudioButton";
import { useId, useCallback, useEffect, useState } from "react";
import { deleteTag, listTags, saveTag, type Tag } from "../../../api/elements";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { Modal } from "../../ui/Modal";
import { StudioField, StudioInput } from "../../ui/StudioFormElements";
import { TagSearchField, TagTree } from "../../ui/TagTree";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { TreeContextMenu } from "../../tree/SidebarSection";

/**
 * Tag configurator (Settings), editor-style: header with
 * "+ Neu", search top-right, plain tag tree rooted at
 * "All Tags". Rename/create use the shared Modal, delete asks
 * via uiConfirm; the context menu offers Neuer Tag / Umbenennen /
 * Löschen. All tree rendering lives in the global `ui/TagTree`.
 */
export function TagsTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [tags, setTags] = useState<Tag[]>([]);
  const [query, setQuery] = useState("");
  const [renameTag, setRenameTag] = useState<Tag | null>(null);
  const [creatingParent, setCreatingParent] = useState<number | null | undefined>(undefined);
  const nameErrorId = useId();
  const [nameTouched, setNameTouched] = useState(false);
  const [draftName, setDraftName] = useState("");
  const nameInvalid = nameTouched && !draftName.trim();
  const [draftParent, setDraftParent] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; tag: Tag | null } | null>(null);

  const load = useCallback(() => {
    void listTags()
      .then(setTags)
      .catch((err) => pushErrorToast(messageOf(err)));
  }, []);

  useEffect(load, [load]);

  const closeDialog = () => {
    setRenameTag(null);
    setCreatingParent(undefined);
    setNameTouched(false);
    setDraftName("");
  };

  const startCreate = (parentId: number | null) => {
    setRenameTag(null);
    setCreatingParent(parentId);
    setNameTouched(false);
    setDraftName("");
    setDraftParent(parentId);
    setMenu(null);
  };

  const startEdit = (tag: Tag) => {
    setCreatingParent(undefined);
    setRenameTag(tag);
    setNameTouched(false);
    setDraftName(tag.name);
    setDraftParent(tag.parent_id);
    setMenu(null);
  };

  const save = async () => {
    if (!draftName.trim()) { setNameTouched(true); return; }
    setBusy(true);
    try {
      await saveTag(csrfToken ?? "", {
        name: draftName.trim(),
        parent_id: draftParent,
        id: renameTag?.id,
      });
      useToastStore.getState().push(renameTag ? t("tags.saved") : t("tags.created"), "success");
      closeDialog();
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (tag: Tag) => {
    setMenu(null);
    if (!(await uiConfirm(t("tags.delete_confirm", { name: tag.name }), { title: t("tags.delete_title"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setBusy(true);
    try {
      await deleteTag(csrfToken ?? "", tag.id);
      useToastStore.getState().push(t("tags.deleted", { name: tag.name }), "success");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminWorkspace
        title={t("tags.title")}
        search={<TagSearchField value={query} onChange={setQuery} />}
        footerLabel={t("tags.title")}
        footerInfo={
          <StudioButton icon="add" disabled={busy} onClick={() => startCreate(null)}>
            {t("common.new")}
          </StudioButton>
        }
      >
      <TagTree
        tags={tags}
        query={query}
        onContextMenu={(tag, x, y) => setMenu({ x, y, tag })}
      />
      {(creatingParent !== undefined || renameTag) && (
        <Modal
          title={renameTag ? t("tags.rename_title") : t("tags.new_title")}
          onClose={closeDialog}
          footer={
            <>
              <button type="button" onClick={closeDialog}>
                {t("common.cancel")}
              </button>
              <StudioButton icon="save" variant="primary" busy={busy} busyLabel={t("common.save_busy")} disabled={!draftName.trim()} onClick={() => void save()}>
                {t("common.save")}
              </StudioButton>
            </>
          }
        >
          <StudioField label={t("tags.name_placeholder")} required
            error={nameInvalid && t("fields.required")} errorId={nameErrorId}>
            <StudioInput
              autoFocus
              value={draftName}
              required
              aria-invalid={nameInvalid || undefined}
              aria-describedby={nameInvalid ? nameErrorId : undefined}
              onBlur={() => setNameTouched(true)}
              aria-label={t("tags.name_placeholder")}
              onChange={(event) => setDraftName(event.target.value)}
              disabled={busy}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void save();
                }
              }}
            />
          </StudioField>
        </Modal>
      )}
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: t("tags.new_child"), icon: "add", action: () => startCreate(menu.tag?.id ?? null) },
            ...(menu.tag
              ? [
                  { label: t("tags.rename"), icon: "edit", action: () => startEdit(menu.tag as Tag) },
                  { label: "", separator: true },
                  { label: t("common.delete"), icon: "delete", danger: true, action: () => void remove(menu.tag as Tag) },
                ]
              : []),
          ]}
        />
      )}
    </AdminWorkspace>
  );
}
