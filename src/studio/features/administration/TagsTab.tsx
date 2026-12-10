// Tag configuration tab of the Verwaltungsbereich (editor-style):
// hierarchical tag tree with create, rename, move and delete. Assignment
// happens in the element editors (ElementExtras).
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useState } from "react";

import { deleteTag, listTags, saveTag, type Tag } from "../../../api/elements";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { Icon } from "../../ui/Icon";

// TagNode is a tag with its children in presentation order.
interface TagNode {
  tag: Tag;
  children: TagNode[];
}

// buildTree groups the flat tag list into a hierarchy (parent before
// child, names sorted, orphans fall back to the root).
function buildTree(tags: Tag[]): TagNode[] {
  const nodes = new Map<number, TagNode>();
  for (const tag of tags) {
    nodes.set(tag.id, { tag, children: [] });
  }
  const roots: TagNode[] = [];
  for (const tag of tags) {
    const node = nodes.get(tag.id)!;
    if (tag.parent_id !== null && nodes.has(tag.parent_id) && tag.parent_id !== tag.id) {
      nodes.get(tag.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortNode = (node: TagNode) => {
    node.children.sort((a, b) => a.tag.name.localeCompare(b.tag.name));
    node.children.forEach(sortNode);
  };
  roots.sort((a, b) => a.tag.name.localeCompare(b.tag.name));
  roots.forEach(sortNode);
  return roots;
}

function flatIds(nodes: TagNode[], depth = 0, result: { node: TagNode; depth: number }[] = []) {
  for (const node of nodes) {
    result.push({ node, depth });
    flatIds(node.children, depth + 1, result);
  }
  return result;
}

// emptyDraft is the form state for create/update.
function emptyDraft(parentId: number | null) {
  return { id: 0, name: "", parent_id: parentId };
}

export function TagsTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [tags, setTags] = useState<Tag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState(emptyDraft(null));
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void listTags()
      .then(setTags)
      .catch((err) => setError(messageOf(err)));
  }, []);

  useEffect(load, [load]);

  const tree = useMemo(() => buildTree(tags), [tags]);
  const rows = useMemo(() => flatIds(tree), [tree]);

  const startCreate = (parentId: number | null) => {
    setEditingId(null);
    setDraft(emptyDraft(parentId));
    setError(null);
    setNotice(null);
  };

  const startEdit = (tag: Tag) => {
    setEditingId(tag.id);
    setDraft({ id: tag.id, name: tag.name, parent_id: tag.parent_id });
    setError(null);
    setNotice(null);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = { name: draft.name.trim(), parent_id: draft.parent_id, id: draft.id || undefined };
      const saved = await saveTag(csrfToken ?? "", payload);
      setNotice(editingId === null ? t("tags.created") : t("tags.saved"));
      setEditingId(null);
      setDraft(emptyDraft(saved.parent_id));
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (tag: Tag) => {
    if (!(await uiConfirm(t("tags.delete_confirm", { name: tag.name }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await deleteTag(csrfToken ?? "", tag.id);
      setNotice(t("tags.deleted", { name: tag.name }));
      if (editingId === tag.id) {
        setEditingId(null);
        setDraft(emptyDraft(null));
      }
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  // parentOptions are all tags except the edited subtree itself (a tag
  // can never become its own descendant).
  const parentOptions = useMemo(() => {
    const blocked = new Set<number>();
    if (editingId !== null) {
      const collect = (id: number) => {
        blocked.add(id);
        for (const tag of tags) {
          if (tag.parent_id === id) {
            collect(tag.id);
          }
        }
      };
      collect(editingId);
    }
    return rows.filter(({ node }) => !blocked.has(node.tag.id));
  }, [rows, tags, editingId]);

  const labelOf = (tag: Tag) => tag.name;

  return (
    <div className="tags-tab">
      <h2>{t("tags.title")}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <button type="button" className="sidebar-action" onClick={() => startCreate(null)}>
        <Icon name="add" aria-hidden /> {t("tags.new")}
      </button>
      <div className="tags-tree">
        {rows.map(({ node, depth }) => {
          const tag = node.tag;
          const isEditing = editingId === tag.id;
          return (
            <div key={tag.id} className="tag-row" style={{ marginLeft: `${depth * 20}px` }}>
              {isEditing ? (
                <div className="tag-edit">
                  <input
                    value={draft.name}
                    placeholder={t("tags.name_placeholder")}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  />
                  <label>
                    Parent
                    <select
                      value={draft.parent_id === null ? "" : String(draft.parent_id)}
                      onChange={(event) =>
                        setDraft({ ...draft, parent_id: event.target.value === "" ? null : Number(event.target.value) })
                      }
                    >
                      <option value="">(Root)</option>
                      {parentOptions.map(({ node: candidate }) => (
                        <option key={candidate.tag.id} value={candidate.tag.id}>
                          {candidate.tag.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" disabled={busy} onClick={() => void save()}>
                    {t("common.save")}
                  </button>
                  <button type="button" onClick={() => setEditingId(null)}>
                    {t("common.cancel")}
                  </button>
                </div>
              ) : (
                <>
                  <span className="tag-label">
                    {labelOf(tag)}
                    {tag.parent_id !== null && <span className="tree-hint"> (Kind)</span>}
                  </span>
                  <button type="button" className="tree-row-action" aria-label={t("tags.create_child", { name: tag.name })} onClick={() => startCreate(tag.id)}>
                    <Icon name="add" aria-hidden />
                  </button>
                  <button type="button" className="tree-row-action" aria-label={t("tags.edit_row", { name: tag.name })} onClick={() => startEdit(tag)}>
                    <Icon name="edit" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="tree-row-action"
                    aria-label={t("tags.delete_row", { name: tag.name })}
                    onClick={() => void remove(tag)}
                  >
                    <Icon name="close" aria-hidden />
                  </button>
                </>
              )}
            </div>
          );
        })}
        {rows.length === 0 && <p className="hint">{t("tags.none")}</p>}
      </div>
      {editingId === null && draft.parent_id !== null && (
        <p className="hint">
          {t("tags.new_child_label", { name: tags.find((tag) => tag.id === draft.parent_id)?.name ?? "?" })}
        </p>
      )}
    </div>
  );
}
