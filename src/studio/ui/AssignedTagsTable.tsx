import type { Tag } from "../../api/elements";
import { useT } from "../i18n";
import { Icon } from "./Icon";
import { tagPath } from "./TagTreePicker";

/**
 * Assigned tags as removable chips (parent path muted, tag name bold),
 * shared by the element tag panels. Removal goes through `onRemove`
 * (the caller owns persistence, so the list stays usable in staged
 * contexts).
 */
export function AssignedTagsTable({
  tags,
  assigned,
  busy = false,
  onRemove,
}: {
  tags: Tag[];
  assigned: Tag[];
  busy?: boolean;
  onRemove: (tag: Tag) => void;
}) {
  const t = useT();
  if (assigned.length === 0) {
    return (
      <div className="assigned-tags-empty">
        <Icon name="sell" aria-hidden />
        <span>{t("tags.none_assigned")}</span>
      </div>
    );
  }
  const sorted = [...assigned].sort((a, b) => tagPath(tags, a).localeCompare(tagPath(tags, b)));
  return (
    <ul className="assigned-tags">
      {sorted.map((tag) => {
        const path = tagPath(tags, tag);
        // "/A/B/Name" → "A / B" (the parents shown muted before the name).
        const parent = path.slice(1, Math.max(1, path.length - tag.name.length)).replace(/\/+$/, "").split("/").join(" / ");
        return (
          <li key={tag.id} className="assigned-tag" title={path}>
            <Icon name="sell" aria-hidden />
            <span className="assigned-tag-text">
              {parent && <span className="assigned-tag-parent">{parent} /</span>}
              <strong>{tag.name}</strong>
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label={t("tags.remove_tag", { name: tag.name })}
              title={t("tags.remove_tag", { name: tag.name })}
              onClick={() => onRemove(tag)}
            >
              <Icon name="close" aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
