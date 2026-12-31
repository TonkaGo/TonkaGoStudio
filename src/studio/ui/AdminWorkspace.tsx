import type { ReactNode } from "react";

import { ActionFooter } from "./ActionFooter";
import type { CreateAction } from "./CreateButton";
import { PageHead } from "./PageHead";

// AdminWorkspace: the shared frame of the flat administration pages
// (redirects, website settings, recycle bin, tags, predefined
// properties, email log, cronjobs, translations, system settings):
// the page head (icon · title · actions · search), an optional
// toolbar row (filters), the scrollable body and the studio action
// footer pinned at the bottom. The master/detail pages use the same
// head and footer through SettingsWorkspace.

export interface AdminWorkspaceProps {
  title?: ReactNode;
  icon?: string;
  /** Secondary text next to the title (e.g. entry count). */
  meta?: ReactNode;
  actions?: ReactNode;
  /** Appended after the actions (e.g. the column chooser). */
  extraActions?: ReactNode;
  search?: ReactNode;
  /** Main action of the page, always at the right end of the head. */
  create?: CreateAction;
  /** Toolbar row below the head (filters, view switches). */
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
  icon,
  meta,
  actions,
  search,
  create,
  head,
  footerInfo,
  footerActions,
  footerLabel,
  flushBody,
  extraActions,
  children,
}: AdminWorkspaceProps) {
  const hasFooter = footerInfo !== undefined || footerActions !== undefined;
  return (
    <div className="admin-workspace">
      <PageHead title={title} icon={icon} meta={meta} actions={extraActions ? <>{actions}{extraActions}</> : actions} search={search} create={create} />
      {head !== undefined && <div className="page-toolbar">{head}</div>}
      <div className={`admin-workspace-body${flushBody ? " admin-workspace-body-flush" : ""}`}>{children}</div>
      {hasFooter && (
        <ActionFooter label={footerLabel ?? ""} info={footerInfo ?? ""}>
          {footerActions}
        </ActionFooter>
      )}
    </div>
  );
}
