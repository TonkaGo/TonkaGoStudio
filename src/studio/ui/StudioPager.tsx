import type { ReactNode } from "react";

import { useT } from "../i18n";
import { StudioButton } from "./StudioButton";

interface Props {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  /** Center status text (already localized by the caller). */
  text?: ReactNode;
  variant?: "standard" | "grid" | "tree";
  /** Blocks paging entirely (e.g. while a row is being edited). */
  disabled?: boolean;
  /** Drops the top margin when embedded in a toolbar row. */
  flush?: boolean;
}

export function StudioPager({
  page, pages, onPage, text, disabled = false, flush = false, variant = "standard",
}: Props) {
  const t = useT();
  if (variant === "tree" && pages <= 1) return null;
  const grid = variant === "grid";
  const controls = (
    <>
      <StudioButton
        variant={grid ? "ghost" : undefined}
        icon="keyboard_arrow_left"
        disabled={disabled || page <= 1 || pages < 1}
        onClick={() => onPage(page - 1)}
        aria-label={grid ? undefined : t("common.previous_page")}
      >
        {grid && t("common.back")}
      </StudioButton>
      <span aria-live="polite">{text ?? t("common.page_of", { page, pages })}</span>
      <StudioButton
        variant={grid ? "ghost" : undefined}
        icon="keyboard_arrow_right"
        iconPosition="end"
        disabled={disabled || page >= pages}
        onClick={() => onPage(page + 1)}
        aria-label={grid ? undefined : t("common.next_page")}
      >
        {grid && t("common.next")}
      </StudioButton>
    </>
  );
  // Grid controls share the existing footer with the page size and actions.
  if (grid) return controls;
  return (
    <div className={variant === "tree" ? "tree-pager" : "studio-pager"} style={flush ? { marginTop: 0 } : undefined}>
      {controls}
    </div>
  );
}
