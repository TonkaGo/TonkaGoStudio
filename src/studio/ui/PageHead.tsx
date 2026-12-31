// PageHead: the one header row of every administration page —
// icon badge, title (+ optional meta such as a count), the page
// actions (create, import, ...) and the search/filter cluster on
// the right, the create button last. Icon and title default to the active tab's admin spec,
// so every page of the Verwaltungsbereich reads the same without
// repeating that wiring per page.
import type { ReactNode } from "react";

import { useT } from "../i18n";
import { adminSpecOf } from "../PluginRail";
import { useTabsStore } from "../workspace/tabsStore";
import { CreateButton, type CreateAction } from "./CreateButton";
import { Icon } from "./Icon";

export interface PageHeadProps {
  title?: ReactNode;
  icon?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  search?: ReactNode;
  create?: CreateAction;
}

export function PageHead({ title, icon, meta, actions, search, create }: PageHeadProps) {
  const t = useT();
  const activeKind = useTabsStore((state) => state.tabs.find((tab) => tab.key === state.activeKey)?.kind);
  const spec = adminSpecOf(activeKind);
  const resolvedTitle = title ?? (spec ? t(spec.labelKey) : null);
  const resolvedIcon = icon ?? spec?.icon;
  return (
    <header className="page-head">
      {resolvedIcon && (
        <span className="page-head-icon" aria-hidden="true">
          <Icon name={resolvedIcon} />
        </span>
      )}
      <div className="page-head-titles">
        {resolvedTitle !== null && <h2 className="page-head-title">{resolvedTitle}</h2>}
        {meta !== undefined && meta !== null && meta !== false && <span className="page-head-meta">{meta}</span>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
      {search && <div className="page-head-search">{search}</div>}
      {create && <div className="page-head-create"><CreateButton {...create} /></div>}
    </header>
  );
}
