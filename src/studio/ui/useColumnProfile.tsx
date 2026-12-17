// Per-user column layout of a grid: the user's choice (which columns, in
// which order) lives in the profile on the server; the hook returns the
// visible columns and a "Columns" button that opens the chooser.
import { useEffect, useState, type ReactNode } from "react";

import { useAuthStore } from "../auth/authStore";
import { useT } from "../i18n";
import { messageOf } from "../shared/messages";
import { ColumnChooserDialog } from "./ColumnChooserDialog";
import type { GridColumn } from "./DataGrid";
import { resolveColumnKeys, useGridProfileStore, type ColumnDef } from "./gridProfile";
import { Icon } from "./Icon";
import { pushErrorToast } from "./toastStore";

/** Chooser entries of a grid, read from the column declarations. */
export function columnDefsOf<R>(columns: GridColumn<R>[]): ColumnDef[] {
  return columns.map((column) => ({
    key: column.key,
    label: column.label ?? (typeof column.header === "string" && column.header ? column.header : column.key),
    required: column.required,
    byDefault: !column.hidden,
  }));
}

export function useColumnProfile<R>(gridKey: string, all: GridColumn<R>[]): { columns: GridColumn<R>[]; control: ReactNode } {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const saved = useGridProfileStore((state) => state.layouts[gridKey]);
  const loadProfile = useGridProfileStore((state) => state.load);
  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const defs = columnDefsOf(all);
  const visibleKeys = resolveColumnKeys(defs, saved);
  const columns = visibleKeys.flatMap((key) => all.filter((column) => column.key === key));

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      setOpen(false);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const control = (
    <>
      <button type="button" className="ghost" title={t("grid.columns_title")} onClick={() => setOpen(true)}>
        <Icon name="view_column" aria-hidden /> {t("grid.columns")}
      </button>
      {open && (
        <ColumnChooserDialog
          defs={defs}
          visible={visibleKeys}
          busy={busy}
          onSave={(keys) => void run(() => useGridProfileStore.getState().save(csrfToken ?? "", gridKey, keys))}
          onReset={() => void run(() => useGridProfileStore.getState().reset(csrfToken ?? "", gridKey))}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
  return { columns, control };
}
