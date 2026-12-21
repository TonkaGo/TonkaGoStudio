import type { ReactNode } from "react";

import { useT } from "../i18n";
import { Icon } from "./Icon";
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

export function GridPager({ page, pages, setPage }: {
  page: number;
  pages: number;
  setPage: (page: number) => void;
}) {
  const t = useT();
  return (
    <>
      <button type="button" className="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>
        <Icon name="keyboard_arrow_left" aria-hidden /> {t("common.back")}
      </button>
      <span>
        {t("common.page_of", { page, pages })}
      </span>
      <button type="button" className="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>
        {t("common.next")} <Icon name="keyboard_arrow_right" aria-hidden />
      </button>
    </>
  );
}
