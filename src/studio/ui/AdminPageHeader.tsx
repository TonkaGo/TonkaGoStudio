import type { ReactNode } from "react";

/**
 * Global page header for the admin area: title and primary
 * actions on the left, optional search/filters on the right —
 * always on a single line, exactly like the ReferenceCMS reference
 * and the rest of the studio. Never wraps title/buttons/search
 * under each other; on narrow widths only the search shrinks.
 */
export function AdminPageHeader({
  title,
  actions,
  search,
}: {
  title: ReactNode;
  actions?: ReactNode;
  search?: ReactNode;
}) {
  return (
    <div className="admin-page-header">
      <div className="admin-page-header-start">
        <h2 className="admin-page-header-title">{title}</h2>
        {actions}
      </div>
      {search && <div className="admin-page-header-search">{search}</div>}
    </div>
  );
}
