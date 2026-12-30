// Elements that an element uses and that use it.
import { useState } from "react";

import type { DependencyEdge, ElementDependencies, ElementKind } from "../../../api/elements";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { PageSizeSelect } from "../../ui/PageSizeSelect";

// DependencyView (editor-style): two tables side by side —
// "Benötigt" (what this element uses) left, "Benötigt von" (who
// uses this element) right — each with Untertyp | Pfad | Öffnen.
// The open icon jumps to the referenced element's tab; each side
// paginates independently (default 20 per page, like the editor).
export function DependencyView({
  dependencies,
  onOpen,
}: {
  dependencies: ElementDependencies | null;
  onOpen: (kind: ElementKind, id: number) => void;
}) {
  const t = useT();
  const [requiresPage, setRequiresPage] = useState(1);
  const [requiredByPage, setRequiredByPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  if (dependencies === null) {
    return <p className="hint">{t("dependencies.loading")}</p>;
  }

  const total = dependencies.requires.length + dependencies.required_by.length;

  const renderSide = (
    titleKey: string,
    rows: DependencyEdge[],
    page: number,
    setPage: (next: number) => void,
    icon: string,
  ) => {
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    const safePage = Math.min(page, pages);
    const slice = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
    return (
      <div className="dependencies-side">
        <h4 className="dependencies-side-title">
          <span className="dependencies-side-icon" aria-hidden><Icon name={icon} aria-hidden /></span>
          <span className="dependencies-side-label">{t(titleKey)}</span>
          <span className="studio-pill">{rows.length}</span>
        </h4>
        <table className="grid-table dependencies-table">
          <thead>
            <tr>
              <th>{t("dependencies.subtype_column")}</th>
              <th>{t("dependencies.path_column")}</th>
              <th>{t("dependencies.open_column")}</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((edge) => (
              <tr
                key={`${edge.kind}-${edge.target_kind}-${edge.target_id}-${edge.field_name ?? ""}`}
                onClick={() => onOpen(edge.target_kind, edge.target_id)}
              >
                <td className="dependencies-subtype" title={edge.target_kind}>
                  <Icon name={subtypeIcon(edge.target_kind)} aria-hidden />
                </td>
                <td>
                  <span className="dependencies-path">{edge.target_path || `#${edge.target_id}`}</span>
                  {edge.field_name && <span className="tree-hint"> ({edge.field_name})</span>}
                </td>
                <td>
                  <button
                    type="button"
                    className="dependencies-open"
                    aria-label={t("dependencies.open_element", { path: edge.target_path || `#${edge.target_id}` })}
                    title={t("dependencies.open_element", { path: edge.target_path || `#${edge.target_id}` })}
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpen(edge.target_kind, edge.target_id);
                    }}
                  >
                    <Icon name="open_in_new" aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="grid-empty">
                  {titleKey === "dependencies.required_title" ? t("dependencies.none") : t("dependencies.not_referenced")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {rows.length > pageSize && (
          <div className="dependencies-pager">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
              <Icon name="keyboard_arrow_left" aria-hidden />
            </button>
            <span>{safePage} / {pages}</span>
            <button type="button" disabled={safePage >= pages} onClick={() => setPage(safePage + 1)}>
              <Icon name="keyboard_arrow_right" aria-hidden />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="extras-dependencies">
      <div className="dependencies-columns">
        {renderSide("dependencies.required_title", dependencies.requires, requiresPage, setRequiresPage, "link")}
        {renderSide("dependencies.required_by_title", dependencies.required_by, requiredByPage, setRequiredByPage, "account_tree")}
      </div>
      {total > 0 && (
        <div className="dependencies-total">
          <span>{t("dependencies.total_entries", { count: total })}</span>
          <div className="dependencies-per-page">
            <PageSizeSelect
              value={pageSize}
              sizes={[10, 20, 50, 100]}
              label={t("dependencies.per_page")}
              onChange={size => {
                setPageSize(size);
                setRequiresPage(1);
                setRequiredByPage(1);
              }}
            />
            <span>{t("dependencies.per_page")}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// subtypeIcon maps a dependency target kind to its editor-style
// material icon in the Untertyp column.
function subtypeIcon(kind: ElementKind): string {
  switch (kind) {
    case "asset":
      return "image";
    case "object":
      return "category";
    default:
      return "description";
  }
}
