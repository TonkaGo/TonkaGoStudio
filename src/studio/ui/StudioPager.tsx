import type { ReactNode } from "react";

import { useT } from "../i18n";
import { Icon } from "./Icon";

interface Props {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  /** Center status text (already localized by the caller). */
  text: ReactNode;
  /** Blocks paging entirely (e.g. while a row is being edited). */
  disabled?: boolean;
  /** Drops the top margin when embedded in a toolbar row. */
  flush?: boolean;
}

// StudioPager: the one pager of the studio — centered icon arrows
// around a status line (see .studio-pager in _studio-form-elements.scss).
export function StudioPager({ page, pages, onPage, text, disabled = false, flush = false }: Props) {
  const t = useT();
  return (
    <div className="studio-pager" style={flush ? { marginTop: 0 } : undefined}>
      <button type="button" disabled={disabled || page <= 1} onClick={() => onPage(Math.max(1, page - 1))} aria-label={t("common.previous_page")}>
        <Icon name="chevron_left" aria-hidden />
      </button>
      <span>{text}</span>
      <button type="button" disabled={disabled || pages === 0 || page >= pages} onClick={() => onPage(page + 1)} aria-label={t("common.next_page")}>
        <Icon name="chevron_right" aria-hidden />
      </button>
    </div>
  );
}
