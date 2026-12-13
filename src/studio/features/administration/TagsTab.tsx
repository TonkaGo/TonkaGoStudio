// Tag configuration tab of the Verwaltungsbereich (editor-style):
// hierarchical tag tree with create, rename, move and delete. Assignment
// happens in the element editors (ElementExtras).
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { deleteTag, listTags, saveTag, type Tag } from "../../../api/elements";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { StudioField, StudioInput } from "../../ui/StudioFormElements";
import { TreeContextMenu } from "../../tree/SidebarSection";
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

export function TagsTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [tags, setTags] = useState<Tag[]>([]);
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [creatingParent, setCreatingParent] = useState<number | null | undefined>(undefined);
  const [draftName, setDraftName] = useState("");
  const [draftParent, setDraftParent] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; tag: Tag | null } | null>(null);

  const load = useCallback(() => {
    void listTags()
      .then(setTags)
      .catch((err) => pushErrorToast(messageOf(err)));
  }, []);

  useEffect(load, [load]);

  const matches = useCallback((needle: string) => {
    const q = needle.trim().toLowerCase();
    if (!q) return () => true;
    return (tag: Tag) => tag.name.toLowerCase().includes(q);
  }, []);
  const filter = matches(query);
  const visibleTags = tags.filter(filter);
  const tree = useMemo(() => buildTree(tags), [tags]);
  const visibleTree = useMemo(() => {
    if (!query.trim()) return tree;
    const keep = new Set(visibleTags.map((tag) => tag.id));
    const prune = (nodes: TagNode[]): TagNode[] =>
      nodes
        .map((node) => ({ tag: node.tag, children: prune(node.children) }))
        .filter((node) => keep.has(node.tag.id) || node.children.length > 0);
    return prune(tree);
  }, [tree, visibleTags, query]);

  const startCreate = (parentId: number | null) => {
    setEditingId(null);
    setCreatingParent(parentId);
    setDraftName("");
    setDraftParent(parentId);
    setMenu(null);
  };

  const startEdit = (tag: Tag) => {
    setEditingId(tag.id);
    setCreatingParent(undefined);
    setDraftName(tag.name);
    setDraftParent(tag.parent_id);
    setMenu(null);
  };

  const save = async () => {
    if (!draftName.trim()) return;
    setBusy(true);
    try {
      const payload = {
        name: draftName.trim(),
        parent_id: draftParent,
        id: editingId ?? undefined,
      };
      await saveTag(csrfToken ?? "", payload);
      useToastStore.getState().push(editingId === null ? t("tags.created") : t("tags.saved"), "success");
      setEditingId(null);
      setCreatingParent(undefined);
      setDraftName("");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (tag: Tag) => {
    setMenu(null);
    if (!(await uiConfirm(t("tags.delete_confirm", { name: tag.name }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setBusy(true);
    try {
      await deleteTag(csrfToken ?? "", tag.id);
      useToastStore.getState().push(t("tags.deleted", { name: tag.name }), "success");
      if (editingId === tag.id) setEditingId(null);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const renderNode = (node: TagNode, depth: number): ReactNode => {
    const tag = node.tag;
    const isEditing = editingId === tag.id;
    return (
      <li key={tag.id}>
        <div
          className={`tag-config-row${isEditing ? " is-editing" : ""}`}
          style={{ marginLeft: `${depth * 20}px` }}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY, tag });
          }}
        >
          {node.children.length > 0 ? (
            <span className="tag-config-toggle" aria-hidden>▾</span>
          ) : (
            <span className="tag-config-toggle" aria-hidden />
          )}
          <Icon name="label" aria-hidden />
          {isEditing ? (
            <span className="tag-config-edit">
              <StudioInput
                autoFocus
                value={draftName}
                placeholder={t("tags.name_placeholder")}
                aria-label={t("tags.name_placeholder")}
                onChange={(event) => setDraftName(event.target.value)}
                disabled={busy}
              />
              <button type="button" className="primary" disabled={busy || !draftName.trim()} onClick={() => void save()}>
                {t("common.save")}
              </button>
              <button type="button" disabled={busy} onClick={() => setEditingId(null)}>
                {t("common.cancel")}
              </button>
            </span>
          ) : (
            <>
              <span className="tag-config-name">{tag.name}</span>
              <span className="tag-config-actions">
                <button type="button" className="tree-row-action" aria-label={t("tags.create_child", { name: tag.name })} onClick={() => startCreate(tag.id)}>
                  <Icon name="add" aria-hidden />
                </button>
                <button type="button" className="tree-row-action" aria-label={t("tags.edit_row", { name: tag.name })} onClick={() => startEdit(tag)}>
                  <Icon name="edit" aria-hidden />
                </button>
                <button type="button" className="tree-row-action" aria-label={t("tags.delete_row", { name: tag.name })} onClick={() => void remove(tag)}>
                  <Icon name="close" aria-hidden />
                </button>
              </span>
            </>
          )}
        </div>
        {node.children.length > 0 && <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <div className="tags-tab tags-configurator">
      <div className="tags-configurator-toolbar">
        <h2>{t("tags.title")}</h2>
        <button type="button" disabled={busy} onClick={() => startCreate(null)}>
          <Icon name="add" aria-hidden /> {t("common.new")}
        </button>
        <span className="tags-configurator-spacer" />
        <label className="tags-configurator-search">
          <Icon name="search" aria-hidden />
          <StudioInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {creatingParent !== undefined && (
        <form
          className="tag-config-create"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <StudioField label={t("tags.new_child_label", { name: creatingParent === null ? t("tags.all_tags") : tags.find((tag) => tag.id === creatingParent)?.name ?? "?" })}>
            <StudioInput
              autoFocus
              value={draftName}
              placeholder={t("tags.name_placeholder")}
              aria-label={t("tags.name_placeholder")}
              onChange={(event) => setDraftName(event.target.value)}
              disabled={busy}
            />
          </StudioField>
          <button type="submit" className="primary" disabled={busy || !draftName.trim()}>
            {t("common.save")}
          </button>
          <button type="button" disabled={busy} onClick={() => setCreatingParent(undefined)}>
            {t("common.cancel")}
          </button>
        </form>
      )}
      <div className="tags-configurator-tree" onContextMenu={(event) => {
        if ((event.target as HTMLElement).closest(".tag-config-row")) return;
        event.preventDefault();
        setMenu({ x: event.clientX, y: event.clientY, tag: null });
      }}>
        <div className="tag-config-row tag-config-root">
          <span className="tag-config-toggle" aria-hidden>▾</span>
          <Icon name="folder_open" aria-hidden />
          <span className="tag-config-name">{t("tags.all_tags")}</span>
        </div>
        <ul>
          {visibleTree.map((node) => renderNode(node, 1))}
        </ul>
        {visibleTags.length === 0 && <p className="hint">{t("tags.none")}</p>}
      </div>
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              label: t("tags.new_child"),
              icon: "add",
              action: () => startCreate(menu.tag?.id ?? null),
            },
            { label: "", separator: true },
            ...(menu.tag
              ? [
                  { label: t("tags.edit_row", { name: menu.tag.name }), icon: "edit", action: () => startEdit(menu.tag as Tag) },
                  { label: t("common.delete"), icon: "delete", danger: true, action: () => void remove(menu.tag as Tag) },
                ]
              : []),
          ]}
        />
      )}
    </div>
  );
}
