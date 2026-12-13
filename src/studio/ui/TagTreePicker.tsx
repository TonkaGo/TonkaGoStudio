import { useMemo, useState, type ReactNode } from "react";
import type { Tag } from "../../api/elements";
import { useT } from "../i18n";
import { Icon } from "./Icon";
import { StudioSearchInput } from "./StudioFormElements";
import { buildTagTree, type TagNode } from "./TagTree";

/**
 * Shared tag tree with checkboxes, search and the virtual
 * "All Tags" root — built like the document/asset/object
 * trees (`.tree`, expand/collapse toggles, connector
 * branches, no list bullets). Used by the element tag
 * assignment panel; the configurator uses TagTree instead
 * (no selection). Presentation only — selection state
 * lives in the caller.
 */
export function TagTreePicker({
  tags,
  selectedIDs,
  onToggle,
  disabled = false,
  searchable = true,
}: {
  tags: Tag[];
  selectedIDs: ReadonlySet<number>;
  onToggle: (tag: Tag, assigned: boolean) => void;
  disabled?: boolean;
  searchable?: boolean;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  const [rootCollapsed, setRootCollapsed] = useState(false);
  const tree = useMemo(() => buildTagTree(tags), [tags]);
  const needle = query.trim().toLowerCase();
  const searching = needle.length > 0;
  const visibleTree = useMemo(() => {
    if (!searching) return tree;
    const keep = new Set(tags.filter((tag) => tag.name.toLowerCase().includes(needle)).map((tag) => tag.id));
    const prune = (nodes: TagNode[]): TagNode[] =>
      nodes
        .map((node) => ({ tag: node.tag, children: prune(node.children) }))
        .filter((node) => keep.has(node.tag.id) || node.children.length > 0);
    return prune(tree);
  }, [tree, tags, needle, searching]);

  const toggle = (id: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderNode = (node: TagNode): ReactNode => {
    const hasChildren = node.children.length > 0;
    const isOpen = searching || !collapsed.has(node.tag.id);
    const assigned = selectedIDs.has(node.tag.id);
    return (
      <li key={node.tag.id}>
        <div className={`tree-row${assigned ? " is-assigned" : ""}`}>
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
          <label className="tree-label tag-tree-check" title={node.tag.name}>
            <input
              type="checkbox"
              checked={assigned}
              disabled={disabled}
              onChange={() => onToggle(node.tag, assigned)}
            />
            <Icon name="label" aria-hidden />
            <span className="tree-node-name">{node.tag.name}</span>
          </label>
        </div>
        {hasChildren && isOpen && <ul>{node.children.map((child) => renderNode(child))}</ul>}
      </li>
    );
  };

  return (
    <div className="tag-tree-picker">
      {searchable && (
        <div className="tag-tree-picker-search">
          <StudioSearchInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            clearLabel={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}
      <div className="tree tag-tree-picker-tree">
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
        {!rootCollapsed && <ul>{visibleTree.map((node) => renderNode(node))}</ul>}
        {tags.length === 0 && <p className="hint">{t("tags.none")}</p>}
      </div>
    </div>
  );
}

/** Builds the "/A/B" display path of a tag from the flat list. */
export function tagPath(tags: Tag[], tag: Tag): string {
  const byID = new Map(tags.map((candidate) => [candidate.id, candidate]));
  const parts: string[] = [];
  let current: Tag | undefined = tag;
  const seen = new Set<number>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    parts.unshift(current.name);
    current = current.parent_id !== null ? byID.get(current.parent_id) : undefined;
  }
  return "/" + parts.join("/");
}
