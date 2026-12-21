import type { ReactNode } from "react";

import { useT } from "../i18n";
import { PageHead } from "./PageHead";

interface ElementGridProps {
  kind: "document" | "asset" | "object";
  title: string;
  icon: string;
  total: number;
  search: ReactNode;
  scope?: ReactNode;
  toolbar: ReactNode;
  embedded?: boolean;
  children: ReactNode;
  pagination?: ReactNode;
  editHint?: boolean;
}

export function ElementGrid({
  kind, title, icon, total, search, scope, toolbar, embedded, children, pagination, editHint,
}: ElementGridProps) {
  const t = useT();
  return (
    <div className={`grid-tab ${kind}-grid${embedded ? " is-embedded" : ""}`}>
      {!embedded && (
        <PageHead title={title} icon={icon} meta={t("common.entries_count", { count: total })} search={search} />
      )}
      {scope}
      <div className="page-toolbar">{toolbar}</div>
      {children}
      {pagination && (
        <div className="grid-pagination">
          {pagination}
          {editHint && <span className="hint">{t("grid.edit_hint")}</span>}
        </div>
      )}
    </div>
  );
}
