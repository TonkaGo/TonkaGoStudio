// Recycle bin of the Verwaltungsbereich: deleted elements in the
// shared grid (sortable, resizable, multi-select) with restore to
// the original path and permanent purge — per row or for the
// selection.
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { Icon } from "../../ui/Icon";
import { pushErrorToast } from "../../ui/toastStore";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { useToastStore } from "../../ui/toastStore";
import { ReloadButton } from "../../ui/ReloadButton";

interface RecycleBinRow {
  id: number;
  element_kind: string;
  element_id: number;
  path: string;
  key_name: string;
  element_type: string;
  deleted_by?: string;
  deleted_at: string;
}

const KIND_ICONS: Record<string, string> = {
  document: "description",
  asset: "inventory_2",
  object: "category",
};

export function RecycleBinTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [entries, setEntries] = useState<RecycleBinRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const load = useCallback(() => {
    setLoading(true);
    void apiJson<RecycleBinRow[]>("/recyclebin")
      .then(setEntries)
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const kindLabel = (kind: string) => t(`common.kind_${kind}`);

  const restore = async (rows: RecycleBinRow[]) => {
    if (rows.length > 1 && !await uiConfirm(t("recyclebin.restore_many") + "\n" + rows.map(row => row.path).join("\n"), {
      title: t("common.restore"), confirmLabel: t("common.restore"),
    })) return;
    const failed = new Set<string>();
    setBusy(true);
    try {
      const ordered = [...rows].sort((a, b) => a.path.split("/").length - b.path.split("/").length);
      for (const row of ordered) {
        try {
          const restored = await apiJson<RecycleBinRow>(`/recyclebin/${row.id}/restore`, { method: "POST" }, csrfToken ?? "");
          useToastStore.getState().push(t("recyclebin.restored", { path: restored.path }), "success");
        } catch (err) {
          failed.add(String(row.id));
          pushErrorToast(row.path + " · " + messageOf(err));
        }
      }
      window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
      setSelected(failed);
      load();
    }
  };

  const purge = async (rows: RecycleBinRow[]) => {
    const message = rows.length === 1
      ? t("recyclebin.purge_confirm", { path: rows[0].path })
      : t("common.confirm_delete_many", { count: rows.length });
    if (!(await uiConfirm(message, { title: t("recyclebin.delete_forever"), confirmLabel: t("recyclebin.delete_forever"), danger: true }))) return;
    setBusy(true);
    try {
      for (const row of rows) {
        await apiFetch(`/recyclebin/${row.id}`, { method: "DELETE" }, csrfToken ?? "");
      }
      useToastStore.getState().push(
        rows.length === 1 ? t("recyclebin.purged", { path: rows[0].path }) : t("common.deleted_many", { count: rows.length }),
        "success",
      );
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
      setSelected(new Set());
      load();
    }
  };

  const allColumns: GridColumn<RecycleBinRow>[] = [
    {
      key: "element_kind",
      required: true,
      header: t("recyclebin.element"),
      width: 260,
      sortValue: (row) => `${row.element_kind} ${row.key_name}`,
      render: (row) => (
        <span className="grid-element-cell">
          <Icon name={KIND_ICONS[row.element_kind] ?? "draft"} aria-hidden />
          <span>{row.key_name}</span>
          <span className="studio-pill">{kindLabel(row.element_kind)}{row.element_type ? ` · ${row.element_type}` : ""}</span>
        </span>
      ),
    },
    { key: "path", header: t("common.path"), width: 340, mono: true },
    { key: "deleted_by", header: t("recyclebin.deleted_by"), width: 140, value: (row) => row.deleted_by || "system" },
    {
      key: "deleted_at",
      header: t("recyclebin.deleted_on"),
      width: 180,
      sortValue: (row) => row.deleted_at,
      render: (row) => new Date(row.deleted_at).toLocaleString(),
    },
  ];

  const selectedRows = entries.filter((row) => selected.has(String(row.id)));

  const profile = useColumnProfile("recyclebin", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: entries.length })}
      footerLabel={t("recyclebin.title")}
      footerInfo={
        <>
          <ReloadButton onReload={load} />
          <span className="data-grid-status">{t("recyclebin.hint")}</span>
        </>
      }
      footerActions={
        selectedRows.length > 0 ? (
          <>
            <StudioButton icon="restore_from_trash" disabled={busy} onClick={() => void restore(selectedRows)}>
              {t("common.restore")} ({selectedRows.length})
            </StudioButton>
            <StudioButton icon="delete_forever" variant="danger" disabled={busy} onClick={() => void purge(selectedRows)}>
              {t("recyclebin.delete_forever")} ({selectedRows.length})
            </StudioButton>
          </>
        ) : (
          <span className="data-grid-status">{t("common.entries_count", { count: entries.length })}</span>
        )
      }
    >
      <DataGrid
        ariaLabel={t("recyclebin.title")}
        rows={entries}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        storageKey="recyclebin"
        loading={loading}
        selection={{ selected, onChange: setSelected }}
        empty={
          <div className="studio-empty">
            <Icon name="delete_sweep" aria-hidden />
            <strong>{t("recyclebin.empty")}</strong>
          </div>
        }
        rowActions={(row) => (
          <>
            <StudioButton icon="restore_from_trash" variant="icon-button" disabled={busy} aria-label={t("common.restore")} title={t("common.restore")} onClick={() => void restore([row])} />
            <StudioButton icon="delete_forever" className="icon-button danger" disabled={busy} aria-label={t("recyclebin.delete_forever")} title={t("recyclebin.delete_forever")} onClick={() => void purge([row])} />
          </>
        )}
      />
    </AdminWorkspace>
  );
}
