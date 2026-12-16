import type { ReactNode } from "react";

import { ActionFooter } from "./ActionFooter";

// AdminWorkspace: the shared white-box layout for the flat
// administration pages (redirects, website settings, recycle bin,
// tags, predefined properties, email log, cronjobs, translations):
// the document-editor chrome in miniature — a subnav-style head
// (title · actions · search, or a custom head row), a scrollable
// body, and the studio action footer pinned at the bottom.

export interface AdminWorkspaceProps {
  title?: ReactNode;
  actions?: ReactNode;
  search?: ReactNode;
  /** Custom header row (replaces title/actions/search) — for pages
      with richer chrome that must stay pinned above the body. */
  head?: ReactNode;
  /** Left cluster of the action footer (links/tools). */
  footerInfo?: ReactNode;
  /** Right cluster of the action footer (count, pager). */
  footerActions?: ReactNode;
  /** Aria label of the action footer (translated by the caller). */
  footerLabel?: string;
  /** Body without the standard inset (pages with their own full-bleed chrome). */
  flushBody?: boolean;
  children: ReactNode;
}

export function AdminWorkspace({
  title,
  actions,
  search,
  head,
  footerInfo,
  footerActions,
  footerLabel,
  flushBody,
  children,
}: AdminWorkspaceProps) {
  const hasHead = head !== undefined || title !== undefined || actions !== undefined || search !== undefined;
  const hasFooter = footerInfo !== undefined || footerActions !== undefined;
  return (
    <div className="admin-workspace">
      {hasHead &&
        (head !== undefined ? (
          <div className="document-subnav admin-workspace-head-custom">{head}</div>
        ) : (
          <div className="admin-workspace-head">
            {title !== undefined && <h2 className="admin-workspace-title">{title}</h2>}
            <div className="admin-workspace-actions">{actions}</div>
            <div className="admin-workspace-search">{search}</div>
          </div>
        ))}
      <div className={`admin-workspace-body${flushBody ? " admin-workspace-body-flush" : ""}`}>{children}</div>
      {hasFooter && (
        <ActionFooter label={footerLabel ?? ""} info={footerInfo ?? ""}>
          {footerActions}
        </ActionFooter>
      )}
    </div>
  );
}
