// Event log of the Verwaltungsbereich: the event bus outbox (newest
// first) with a name filter ("document.*", "form.submitted"), the data
// of each event and — for admins — security events and the delivery
// state of the subscribers. Requires events.view (or admin).
import { useT } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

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
import { useAuthStore } from "../../auth/authStore";

interface EventRow {
  id: number;
  name: string;
  kind?: string;
  element_id?: number;
  path?: string;
  user_id?: number;
  source?: string;
  origin?: string;
  depth?: number;
  security?: boolean;
  data?: Record<string, unknown>;
  time: string;
}

interface SubscriberRow {
  name: string;
  pattern: string;
  last_id: number;
  pending: number;
  failures: number;
  last_error?: string;
}

const PAGE = 200;

export function EventLogTab() {
  const t = useT();
  const openTab = useOpenTab();
  const isAdmin = useAuthStore((state) => Boolean(state.user?.is_admin));
  const [rows, setRows] = useState<EventRow[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);
  const [filter, setFilter] = useState("");
  const [applied, setApplied] = useState("");
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);

  const fetchPage = useCallback(
    (before: number) => {
      const params = new URLSearchParams({ limit: String(PAGE) });
      if (applied) params.set("name", applied);
      if (before) params.set("before", String(before));
      return apiJson<{ events: EventRow[] | null }>(`/event-log?${params.toString()}`).then((answer) => answer.events ?? []);
    },
    [applied],
  );

  const load = useCallback(() => {
    setLoading(true);
    void fetchPage(0)
      .then((list) => {
        setRows(list);
        setMore(list.length === PAGE);
      })
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => setLoading(false));
    if (isAdmin) {
      void apiJson<{ subscribers: SubscriberRow[] | null }>("/event-log/subscribers")
        .then((answer) => setSubscribers(answer.subscribers ?? []))
        .catch(() => setSubscribers([]));
    }
  }, [fetchPage, isAdmin]);

  useEffect(load, [load]);

  const loadMore = () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    void fetchPage(last.id)
      .then((list) => {
        setRows((current) => [...current, ...list]);
        setMore(list.length === PAGE);
      })
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  const openElement = (row: EventRow) => {
    if (!row.element_id || !row.kind) return;
    if (row.kind === "document" || row.kind === "object" || row.kind === "asset") {
      openTab({ kind: row.kind, ref: row.element_id, title: row.path || `${row.kind} ${row.element_id}` });
    }
  };

  const allColumns: GridColumn<EventRow>[] = [
    {
      key: "time",
      header: t("eventlog.time"),
      width: 170,
      sortValue: (row) => row.time,
      render: (row) => new Date(row.time).toLocaleString(),
    },
    {
      key: "name",
      required: true,
      header: t("eventlog.event"),
      width: 220,
      render: (row) => (
        <span className={`studio-pill ${row.security ? "is-danger" : row.name.startsWith("custom.") ? "is-info" : ""}`}>
          {row.name}
        </span>
      ),
    },
    { key: "path", header: t("eventlog.element"), width: 260, value: (row) => row.path || (row.element_id ? `#${row.element_id}` : "") },
    { key: "source", header: t("eventlog.source"), width: 110, value: (row) => row.source ?? "" },
    { key: "user_id", header: t("eventlog.user"), width: 90, value: (row) => (row.user_id ? String(row.user_id) : "") },
    {
      key: "data",
      header: t("eventlog.data"),
      width: 380,
      value: (row) => (row.data && Object.keys(row.data).length ? JSON.stringify(row.data) : ""),
      render: (row) => {
        const text = row.data && Object.keys(row.data).length ? JSON.stringify(row.data) : "";
        return text ? <code className="event-log-data" title={text}>{text}</code> : null;
      },
    },
    { key: "origin", header: t("eventlog.origin"), width: 140, value: (row) => (row.origin ? `${row.origin} (${row.depth ?? 0})` : "") },
  ];

  const profile = useColumnProfile("event-log", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: rows.length })}
      search={
        <form
          className="event-log-filter"
          onSubmit={(event) => {
            event.preventDefault();
            setApplied(filter.trim());
          }}
        >
          <StudioSearchInput
            placeholder={t("eventlog.filter_placeholder")}
            aria-label={t("eventlog.filter")}
            clearLabel={t("eventlog.filter")}
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              if (!event.target.value) setApplied("");
            }}
          />
        </form>
      }
      footerLabel={t("eventlog.title")}
      footerInfo={<ReloadButton onReload={load} />}
      footerActions={
        more ? (
          <button type="button" className="secondary" onClick={loadMore}>
            {t("eventlog.load_more")}
          </button>
        ) : (
          <span className="data-grid-status">{t("common.entries_count", { count: rows.length })}</span>
        )
      }
    >
      {isAdmin && subscribers.length > 0 && (
        <div className="event-log-subscribers" aria-label={t("eventlog.subscribers")}>
          <strong>{t("eventlog.subscribers")}</strong>
          {subscribers.map((subscriber) => (
            <span
              key={subscriber.name}
              className={`studio-pill ${subscriber.failures > 0 ? "is-danger" : subscriber.pending > 0 ? "is-warning" : "is-success"}`}
              title={`${subscriber.pattern}${subscriber.last_error ? `\n${subscriber.last_error}` : ""}`}
            >
              {subscriber.name}
              {subscriber.pending > 0 ? ` · ${t("eventlog.pending", { count: subscriber.pending })}` : ""}
            </span>
          ))}
        </div>
      )}
      <DataGrid
        ariaLabel={t("eventlog.title")}
        rows={rows}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        storageKey="event-log"
        loading={loading}
        rowClassName={(row) => (row.security ? "is-error-row" : undefined)}
        onRowOpen={openElement}
        empty={
          <div className="studio-empty">
            <Icon name="bolt" aria-hidden />
            <strong>{t("eventlog.none_yet")}</strong>
          </div>
        }
      />
    </AdminWorkspace>
  );
}
