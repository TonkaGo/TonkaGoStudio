// E-Mail-Log of the Verwaltungsbereich: send attempts, newest first, in
// the shared grid. Search and paging run on the server, so the whole log
// is reachable; a row opens the mail with parameters and preview.
// Requires settings.manage.
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "../../../api/client";
import { messageOf } from "../../shared/messages";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { Icon } from "../../ui/Icon";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { pushErrorToast } from "../../ui/toastStore";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { useOpenTab } from "../../workspace/tabRoutes";
import { LogFooterTools } from "./LogFooterTools";
import { EmailLogDetail, type EmailLogRow } from "./EmailLogDetail";

const PAGE = 100;

async function readPage(search: string, before?: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: String(PAGE) });
  if (search.trim()) params.set("q", search.trim());
  if (before) params.set("before", String(before));
  const response = await apiFetch(`/emails?${params}`, { signal });
  const page = await response.json() as EmailLogRow[];
  return { page, total: Number(response.headers.get("X-Total-Count") ?? page.length) };
}

export function EmailLogTab() {
  const t = useT();
  const openTab = useOpenTab();
  const [rows, setRows] = useState<EmailLogRow[]>([]);
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [loading, setLoading] = useState(true);

  const [total, setTotal] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const request = useRef(0);

  // before continues after the last loaded mail; only the answer of the
  // newest request counts.
  const fetchPage = useCallback(async (search: string, before?: number) => {
    const current = ++request.current;
    setLoading(true);
    try {
      const { page, total } = await readPage(search, before);
      if (current !== request.current) return;
      setRows((known) => (before ? [...known, ...page] : page));
      setTotal(total);
      setApplied(search);
    } catch (err) {
      if (current === request.current) pushErrorToast(messageOf(err));
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, []);
  const load = useCallback(() => fetchPage(query), [fetchPage, query]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), query ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [load, query]);
  const openDocument = (id: number) => openTab({ kind: "document", ref: id, title: `${t("emaillog.document_ref")} ${id}` });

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
    { key: "recipients", header: t("emaillog.recipient"), width: 260, value: (row) => [...(row.recipients ?? []), ...(row.cc ?? []), ...(row.bcc ?? [])].join(", ") },
    { key: "sender", header: t("documents.email_from"), width: 220, value: (row) => row.sender ?? "" },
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
              openDocument(row.document_id!);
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
      meta={t("common.entries_count", { count: total })}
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
        <LogFooterTools
          name="email-log"
          columns={profile.columns}
          disabled={loading || rows.length === 0 || query !== applied}
          onReload={load}
          pageSize={PAGE}
          readPage={async (last, signal) => (await readPage(applied, last?.id, signal)).page}
        />
      }
      footerActions={
        <>
          <span className="data-grid-status">{t("emaillog.shown", { shown: rows.length, total })}</span>
          {rows.length > 0 && rows.length < total && (
            <StudioButton icon="expand_more" disabled={loading || query !== applied} onClick={() => void fetchPage(applied, rows[rows.length - 1].id)}>
              {t("emaillog.load_more")}
            </StudioButton>
          )}
        </>
      }
    >
      <DataGrid
        ariaLabel={t("emaillog.title")}
        rows={rows}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        storageKey="email-log"
        loading={loading}
        rowClassName={(row) => (row.status === "error" ? "is-error-row" : undefined)}
        onRowOpen={(row) => setOpenId(row.id)}
        rowActions={(row) => (
          <StudioButton icon="visibility" variant="icon-button" title={t("emaillog.show")} aria-label={t("emaillog.show")} onClick={() => setOpenId(row.id)} />
        )}
        empty={
          <div className="studio-empty">
            <Icon name="mail" aria-hidden />
            <strong>{t("emaillog.none_yet")}</strong>
          </div>
        }
      />
      {openId !== null && (
        <EmailLogDetail
          key={openId}
          id={openId}
          onClose={() => setOpenId(null)}
          onOpenDocument={(id) => {
            setOpenId(null);
            openDocument(id);
          }}
        />
      )}
    </AdminWorkspace>
  );
}
