// E-Mail-Log of the Verwaltungsbereich: newest send attempts with
// status and error messages in the shared grid (sortable, filterable
// by text). Requires settings.manage.
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useState } from "react";

import { apiJson } from "../../../api/client";
import { messageOf } from "../../shared/messages";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { Icon } from "../../ui/Icon";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { pushErrorToast } from "../../ui/toastStore";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { useOpenTab } from "../../workspace/tabRoutes";
import { ReloadButton } from "../../ui/ReloadButton";

interface EmailLogRow {
  id: number;
  document_id?: number;
  subject: string;
  recipients: string[];
  status: "sent" | "error";
  error?: string;
  sent_at: string;
}

export function EmailLogTab() {
  const t = useT();
  const openTab = useOpenTab();
  const [rows, setRows] = useState<EmailLogRow[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    void apiJson<EmailLogRow[]>("/emails")
      .then(setRows)
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) =>
      row.subject.toLowerCase().includes(needle) || row.recipients.some((recipient) => recipient.toLowerCase().includes(needle)));
  }, [rows, query]);

  const allColumns: GridColumn<EmailLogRow>[] = [
    {
      key: "status",
      header: t("common.status"),
      width: 110,
      render: (row) => (
        <span className={`studio-pill ${row.status === "sent" ? "is-success" : "is-danger"}`}>
          <Icon name={row.status === "sent" ? "check" : "error"} aria-hidden />
          {row.status === "sent" ? t("emaillog.sent") : t("common.error")}
        </span>
      ),
    },
    { key: "subject", required: true, header: t("documents.email_subject"), width: 280 },
    { key: "recipients", header: t("emaillog.recipient"), width: 260, value: (row) => row.recipients.join(", ") },
    {
      key: "sent_at",
      header: t("emaillog.sent"),
      width: 170,
      sortValue: (row) => row.sent_at,
      render: (row) => new Date(row.sent_at).toLocaleString(),
    },
    {
      key: "document_id",
      header: t("emaillog.document"),
      width: 130,
      render: (row) =>
        row.document_id ? (
          <button
            type="button"
            className="linklike"
            onClick={(event) => {
              event.stopPropagation();
              openTab({ kind: "document", ref: row.document_id!, title: `${t("emaillog.document_ref")} ${row.document_id}` });
            }}
          >
            {t("emaillog.document_ref")} {row.document_id}
          </button>
        ) : "—",
    },
    { key: "error", header: t("common.error"), width: 280, render: (row) => (row.error ? <span className="email-log-error" title={row.error}>{row.error}</span> : null) },
  ];

  const profile = useColumnProfile("email-log", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: rows.length })}
      search={
        <StudioSearchInput
          placeholder={t("common.search")}
          aria-label={t("common.search")}
          clearLabel={t("common.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      }
      footerLabel={t("emaillog.title")}
      footerInfo={
        <ReloadButton onReload={load} />
      }
      footerActions={<span className="data-grid-status">{t("common.entries_count", { count: filtered.length })}</span>}
    >
      <DataGrid
        ariaLabel={t("emaillog.title")}
        rows={filtered}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        storageKey="email-log"
        loading={loading}
        rowClassName={(row) => (row.status === "error" ? "is-error-row" : undefined)}
        onRowOpen={(row) => {
          if (row.document_id) openTab({ kind: "document", ref: row.document_id, title: `${t("emaillog.document_ref")} ${row.document_id}` });
        }}
        empty={
          <div className="studio-empty">
            <Icon name="mail" aria-hidden />
            <strong>{t("emaillog.none_yet")}</strong>
          </div>
        }
      />
    </AdminWorkspace>
  );
}
