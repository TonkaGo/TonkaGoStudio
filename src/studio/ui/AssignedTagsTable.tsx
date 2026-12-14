import type { Tag } from "../../api/elements";
import { useT } from "../i18n";
import { Icon } from "./Icon";
import { tagPath } from "./TagTreePicker";

/**
 * "Zugewiesene Tags" table (Path | Remove) shared by the element
 * tag panels. Removal goes through `onRemove` (the caller owns
 * persistence, so the table stays usable in staged contexts).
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
  return (
    <table className="grid-table assigned-tags-table">
      <thead>
        <tr>
          <th>
            {t("tags.path_column")}
            <span className="grid-sort-icon" aria-hidden>
              <Icon name="keyboard_arrow_up" aria-hidden />
              <Icon name="keyboard_arrow_down" aria-hidden />
            </span>
          </th>
          <th>{t("tags.remove_column")}</th>
        </tr>
      </thead>
      <tbody>
        {assigned.map((tag) => (
          <tr key={tag.id}>
            <td>{tagPath(tags, tag)}</td>
            <td>
              <button
                type="button"
                className="extras-remove"
                disabled={busy}
                aria-label={t("tags.remove_tag", { name: tag.name })}
                title={t("tags.remove_tag", { name: tag.name })}
                onClick={() => onRemove(tag)}
              >
                <Icon name="delete" aria-hidden />
              </button>
            </td>
          </tr>
        ))}
        {assigned.length === 0 && (
          <tr>
            <td colSpan={2} className="grid-empty">
              {t("tags.none_assigned")}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
