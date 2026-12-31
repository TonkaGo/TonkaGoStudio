// Actions shared by the tables that are edited in place (properties,
// website settings, redirects, quantity values).
import { useT } from "../i18n";
import { StudioButton } from "./StudioButton";

// End of a row: discard the unsaved new row or delete a saved one.
export function GridRowAction({ draft, onDiscard, onDelete }: { draft?: boolean; onDiscard: () => void; onDelete: () => void }) {
  const t = useT();
  return draft
    ? <StudioButton icon="close" variant="icon-button" aria-label={t("common.cancel")} title={t("common.cancel")} onClick={onDiscard} />
    : <StudioButton icon="delete" className="icon-button danger" aria-label={t("common.delete")} title={t("common.delete")} onClick={onDelete} />;
}

// Footer: delete the selected rows and show how many are listed.
export function GridFooterActions({ selected, total, onDelete }: { selected: number; total: number; onDelete: () => void }) {
  const t = useT();
  return (
    <>
      {selected > 0 && (
        <StudioButton icon="delete" variant="danger" onClick={onDelete}>
          {t("common.delete_selected", { count: selected })}
        </StudioButton>
      )}
      <span className="data-grid-status">{t("common.entries_count", { count: total })}</span>
    </>
  );
}
