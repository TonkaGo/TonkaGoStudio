import { useMemo, type ReactNode } from "react";
import type { Tag } from "../../api/elements";
import { useT } from "../i18n";
import { Icon } from "./Icon";
import { StudioInput } from "./StudioFormElements";
import { TagTreePicker } from "./TagTreePicker";

export type TagNode = { tag: Tag; children: TagNode[] };

/** Nests the flat tag list (roots first, children sorted by name). */
export function buildTagTree(tags: Tag[]): TagNode[] {
  const byParent = new Map<number | null, Tag[]>();
  for (const tag of tags) {
    const list = byParent.get(tag.parent_id) ?? [];
    list.push(tag);
    byParent.set(tag.parent_id, list);
  }
  const build = (parentID: number | null): TagNode[] =>
    (byParent.get(parentID) ?? [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((tag) => ({ tag, children: build(tag.id) }));
  return build(null);
}

/**
 * Shared tag tree (configurator). Renders the virtual "All Tags"
 * root and nested tag rows; rename/create/delete happen in the
 * caller via the callbacks (context menu / action buttons are
 * rendered by the global `TreeContextMenu`).
 */
export function TagTree({
  tags,
  query = "",
  onContextMenu,
}: {
  tags: Tag[];
  query?: string;
  onContextMenu?: (tag: Tag | null, x: number, y: number) => void;
}) {
  const t = useT();
  const tree = useMemo(() => buildTagTree(tags), [tags]);
  const needle = query.trim().toLowerCase();
  const visibleTree = useMemo(() => {
    if (!needle) return tree;
    const keep = new Set(tags.filter((tag) => tag.name.toLowerCase().includes(needle)).map((tag) => tag.id));
    const prune = (nodes: TagNode[]): TagNode[] =>
      nodes
        .map((node) => ({ tag: node.tag, children: prune(node.children) }))
        .filter((node) => keep.has(node.tag.id) || node.children.length > 0);
    return prune(tree);
  }, [tree, tags, needle]);

  const renderNode = (node: TagNode, depth: number): ReactNode => (
    <li key={node.tag.id}>
      <div
        className="tag-tree-row tag-tree-config-row"
        style={{ paddingLeft: `${depth * 22}px` }}
        onContextMenu={
          onContextMenu
            ? (event) => {
                event.preventDefault();
                onContextMenu(node.tag, event.clientX, event.clientY);
              }
            : undefined
        }
      >
        {node.children.length > 0 ? (
          <span className="tag-tree-toggle" aria-hidden>▾</span>
        ) : (
          <span className="tag-tree-toggle" aria-hidden />
        )}
        <Icon name="label" aria-hidden />
        <span className="tag-tree-name">{node.tag.name}</span>
      </div>
      {node.children.length > 0 && <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul>}
    </li>
  );

  return (
    <div
      className="tag-tree"
      onContextMenu={
        onContextMenu
          ? (event) => {
              if ((event.target as HTMLElement).closest(".tag-tree-config-row")) return;
              event.preventDefault();
              onContextMenu(null, event.clientX, event.clientY);
            }
          : undefined
      }
    >
      <div className="tag-tree-row tag-tree-root">
        <span className="tag-tree-toggle" aria-hidden>▾</span>
        <Icon name="folder_open" aria-hidden />
        <span>{t("tags.all_tags")}</span>
      </div>
      <ul>
        {visibleTree.map((node) => renderNode(node, 1))}
      </ul>
      {tags.length === 0 && <p className="hint">{t("tags.none")}</p>}
    </div>
  );
}

/**
 * Search field for tag trees (shared by configurator + picker);
 * the value lives in the caller so both trees filter alike.
 */
export function TagSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  return (
    <label className="tag-search-field">
      <Icon name="search" aria-hidden />
      <StudioInput
        value={value}
        placeholder={t("common.search")}
        aria-label={t("common.search")}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export { TagTreePicker };
