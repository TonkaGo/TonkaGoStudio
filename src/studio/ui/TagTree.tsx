import { useMemo, useState, type ReactNode } from "react";
import type { Tag } from "../../api/elements";
import { useT } from "../i18n";
import { Icon } from "./Icon";
import { StudioSearchInput } from "./StudioFormElements";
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
 * Shared tag tree (configurator), built like the document/asset/
 * object trees: `.tree` structure with real expand/collapse
 * toggle buttons (chevron_right/expand_more, aria-expanded),
 * connector branches and the same row styling — no list bullets.
 * Rename/create/delete stay in the caller (context menu).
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
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  const [rootCollapsed, setRootCollapsed] = useState(false);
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
  // While searching, everything stays expanded (matches visible).
  const searching = needle.length > 0;

  const toggle = (id: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderNode = (node: TagNode, depth: number): ReactNode => {
    const hasChildren = node.children.length > 0;
    const isOpen = searching || !collapsed.has(node.tag.id);
    return (
      <li key={node.tag.id}>
        <div
          className="tree-row tag-tree-config-row"
          onContextMenu={
            onContextMenu
              ? (event) => {
                  event.preventDefault();
                  onContextMenu(node.tag, event.clientX, event.clientY);
                }
              : undefined
          }
        >
          {hasChildren ? (
            <button
              type="button"
              className="tree-toggle"
              onClick={() => toggle(node.tag.id)}
              aria-expanded={isOpen}
              aria-label={node.tag.name}
            >
              <Icon name={isOpen ? "expand_more" : "chevron_right"} aria-hidden />
            </button>
          ) : (
            <span className="tree-toggle" aria-hidden="true" />
          )}
          <span className="tree-label" title={node.tag.name}>
            <Icon name="label" aria-hidden />
            <span className="tree-node-name">{node.tag.name}</span>
          </span>
        </div>
        {hasChildren && isOpen && <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <div
      className="tree tag-tree"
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
      <div className="tree-row tag-tree-root-row">
        <button
          type="button"
          className="tree-toggle"
          onClick={() => setRootCollapsed((prev) => !prev)}
          aria-expanded={!rootCollapsed}
          aria-label={t("tags.all_tags")}
        >
          <Icon name={rootCollapsed ? "chevron_right" : "expand_more"} aria-hidden />
        </button>
        <span className="tree-label" title={t("tags.all_tags")}>
          <Icon name="folder_open" aria-hidden />
          <span className="tree-node-name">{t("tags.all_tags")}</span>
        </span>
      </div>
      {!rootCollapsed && <ul>{visibleTree.map((node) => renderNode(node, 1))}</ul>}
      {tags.length === 0 && <p className="hint">{t("tags.none")}</p>}
    </div>
  );
}

/**
 * Search field for tag trees (shared by configurator + picker);
 * the value lives in the caller so both trees filter alike.
 * Renders the global StudioSearchInput (icon inside the field).
 */
export function TagSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const searchLabel = t("common.search");
  return (
    <StudioSearchInput
      className="tag-search-field"
      value={value}
      placeholder={searchLabel}
      aria-label={searchLabel}
      clearLabel={searchLabel}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export { TagTreePicker };
