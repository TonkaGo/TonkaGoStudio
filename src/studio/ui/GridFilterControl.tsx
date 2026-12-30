// Filter of a grid: the toolbar shows the saved filters and a button that
// opens the dialog. The grid supplies its own fields; saving, choosing and
// deleting filters is the same everywhere.
import { useEffect, useState, type ReactNode } from "react";

import { deleteGridFilter, listGridFilters, saveGridFilter, type FilterGrid, type SavedGridFilter } from "../../api/gridFilters";
import { useAuthStore } from "../auth/authStore";
import { useT } from "../i18n";
import { messageOf } from "../shared/messages";
import { uiConfirmDelete } from "./dialogs";
import { Modal } from "./Modal";
import { StudioButton } from "./StudioButton";
import { StudioSelect } from "./StudioSelect";
import { pushErrorToast, useToastStore } from "./toastStore";

interface GridFilterControlProps<T> {
  grid: FilterGrid;
  value: T;
  empty: T;
  /** Number of criteria that the dialog holds and that are in use. */
  active: number;
  parse: (saved: unknown) => T;
  onApply: (value: T) => void;
  children: (draft: T, change: (patch: Partial<T>) => void) => ReactNode;
}

export function GridFilterControl<T extends object>({ grid, value, empty, active, parse, onApply, children }: GridFilterControlProps<T>) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken) ?? "";
  const [saved, setSaved] = useState<SavedGridFilter[]>([]);
  const [draft, setDraft] = useState<T | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    listGridFilters()
      .then((all) => { if (live) setSaved(all.filter((entry) => entry.grid === grid)); })
      .catch((error) => { if (live) pushErrorToast(messageOf(error)); });
    return () => { live = false; };
  }, [grid]);

  // The saved filter that equals the criteria in use, however they were set.
  const inUse = JSON.stringify(value);
  const chosen = saved.find((entry) => JSON.stringify(parse(entry.filter)) === inUse);
  const apply = (next: T) => {
    setDraft(null);
    onApply(next);
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      pushErrorToast(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const save = () => run(async () => {
    if (!draft) return;
    const entry = await saveGridFilter(csrfToken, grid, name.trim(), draft);
    setSaved((list) => [...list.filter((other) => other.id !== entry.id), entry].sort((a, b) => a.name.localeCompare(b.name)));
    useToastStore.getState().push(t("grid.filter_saved", { name: entry.name }), "success");
    apply(draft);
  });
  const remove = async () => {
    if (!chosen || !(await uiConfirmDelete(t("grid.filter_delete_confirm", { name: chosen.name })))) return;
    await run(async () => {
      await deleteGridFilter(csrfToken, chosen.id);
      setSaved((list) => list.filter((entry) => entry.id !== chosen.id));
      setName("");
    });
  };

  return (
    <>
      {saved.length > 0 && (
        <StudioSelect
          value={chosen ? String(chosen.id) : ""}
          ariaLabel={t("grid.filter_saved_list")}
          options={[{ value: "", label: t("grid.filter_none") }, ...saved.map((entry) => ({ value: String(entry.id), label: entry.name }))]}
          onChange={(id) => {
            const entry = saved.find((candidate) => String(candidate.id) === id);
            apply(entry ? parse(entry.filter) : empty);
          }}
        />
      )}
      <StudioButton
        icon="filter_list"
        variant="ghost"
        className={active > 0 ? "is-active" : undefined}
        onClick={() => {
          setName(chosen?.name ?? "");
          setDraft(value);
        }}
      >
        {active > 0 ? t("grid.filter_count", { count: active }) : t("grid.filter")}
      </StudioButton>
      {draft && (
        <Modal
          title={t("grid.filter")}
          subtitle={t("grid.filter_hint")}
          icon="filter_list"
          size="lg"
          onClose={() => setDraft(null)}
          dismissOnBackdrop={false}
          closeDisabled={busy}
          footer={(
            <>
              <StudioButton variant="ghost" disabled={busy} onClick={() => apply(empty)}>{t("grid.filter_reset")}</StudioButton>
              <span className="grid-spacer" />
              <button type="button" disabled={busy} onClick={() => setDraft(null)}>{t("common.cancel")}</button>
              <StudioButton variant="primary" disabled={busy} onClick={() => apply(draft)}>{t("common.apply")}</StudioButton>
            </>
          )}
        >
          <div className="modal-form grid-filter">
            {children(draft, (patch) => setDraft((previous) => (previous ? { ...previous, ...patch } : previous)))}
            <div className="grid-filter-save">
              <label className="field">
                <span>{t("grid.filter_name")}</span>
                <input type="text" value={name} maxLength={80} disabled={busy} onChange={(event) => setName(event.target.value)} />
              </label>
              <StudioButton icon="bookmark_add" variant="ghost" disabled={busy || !name.trim()} onClick={() => void save()}>{t("grid.filter_save")}</StudioButton>
              {chosen && (
                <StudioButton icon="delete" variant="danger" disabled={busy} onClick={() => void remove()}>{t("common.delete")}</StudioButton>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
