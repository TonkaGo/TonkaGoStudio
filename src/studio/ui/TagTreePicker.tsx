import { useMemo, useState } from "react";
import type { Tag } from "../../api/elements";
import { useT } from "../i18n";
import { Icon } from "./Icon";
import { StudioSearchInput } from "./StudioFormElements";

/**
 * Shared tag tree with checkboxes, search and the virtual
 * "All Tags" root. Used by the element tag assignment panel;
 * the configurator uses {@link TagTree} instead (no selection).
 * Presentation only — selection state lives in the caller.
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
  const byID = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);
  const needle = query.trim().toLowerCase();

  const rows = useMemo(() => {
    const result: { tag: Tag; depth: number }[] = [];
    const isDescendant = (candidate: Tag, ancestorID: number) => {
      let current: Tag | undefined = candidate;
      const seen = new Set<number>();
      while (current && current.parent_id !== null && !seen.has(current.id)) {
        seen.add(current.id);
        if (current.parent_id === ancestorID) return true;
        current = byID.get(current.parent_id);
      }
      return false;
    };
    const walk = (parentID: number | null, depth: number) => {
      for (const tag of tags.filter((candidate) => candidate.parent_id === parentID)) {
        const visible =
          !needle ||
          tag.name.toLowerCase().includes(needle) ||
          tags.some((candidate) => candidate.name.toLowerCase().includes(needle) && isDescendant(candidate, tag.id));
        if (visible) {
          result.push({ tag, depth });
          walk(tag.id, depth + 1);
        }
      }
    };
    walk(null, 0);
    return result;
  }, [tags, needle, byID]);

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
      <div className="tag-tree-picker-tree">
        <div className="tag-tree-root">
          <span className="tag-tree-toggle" aria-hidden>▾</span>
          <Icon name="folder_open" aria-hidden />
          <span>{t("tags.all_tags")}</span>
        </div>
        {rows.map(({ tag, depth }) => {
          const assigned = selectedIDs.has(tag.id);
          return (
            <label
              key={tag.id}
              className={`tag-tree-row${assigned ? " is-assigned" : ""}`}
              style={{ paddingLeft: `${(depth + 1) * 22}px` }}
            >
              <input
                type="checkbox"
                checked={assigned}
                disabled={disabled}
                onChange={() => onToggle(tag, assigned)}
              />
              <Icon name="label" aria-hidden />
              <span>{tag.name}</span>
            </label>
          );
        })}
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
