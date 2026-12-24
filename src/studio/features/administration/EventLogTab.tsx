// Event log for administrators: the event bus outbox (newest
// first) with a name filter ("document.*", "form.submitted"), the data
// of each event and — for admins — security events and the delivery
// state of the subscribers. Requires events.view (or admin).
import { useT } from "../../i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiJson } from "../../../api/client";
import { messageOf } from "../../shared/messages";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { Icon } from "../../ui/Icon";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { LogDetails } from "./LogDetails";
import { emptyFilters, eventTone, logQuery } from "./eventLog";
import { StudioSelect } from "../../ui/StudioSelect";
import { StudioInput, StudioSearchInput } from "../../ui/StudioFormElements";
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
  username?: string;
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
  const [bundles, setBundles] = useState<string[]>([]);
  const [filter, setFilter] = useState(emptyFilters);
  const [applied, setApplied] = useState("");
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);

  const request = useRef(0);
  const load = useCallback((before?: number) => {
    const id = ++request.current;
    const params = new URLSearchParams(applied);
    params.set("limit", String(PAGE));
    if (before) params.set("before", String(before));
    else {
      params.set("include_bundles", "1");
      setRows([]);
      setMore(false);
    }
    setLoading(true);
    void apiJson<{ events: EventRow[] | null; bundles?: string[] }>(`/event-log?${params}`)
      .then(({ events, bundles }) => {
        if (id !== request.current) return;
        const list = events ?? [];
        if (bundles) setBundles(bundles);
        else setBundles(current => [...new Set([...current, ...list.flatMap(row =>
          typeof row.data?.bundle === "string" ? [row.data.bundle] : [])])].sort());
        setRows(current => before ? [...current, ...list] : list);
        setMore(list.length === PAGE);
      })
      .catch(err => { if (id === request.current) pushErrorToast(messageOf(err)); })
      .finally(() => { if (id === request.current) setLoading(false); });
  }, [applied]);

  useEffect(() => {
    load();
    return () => { request.current++; };
  }, [load]);

  const loadSubscribers = useCallback(() => {
    if (!isAdmin) return;
    void apiJson<{ subscribers: SubscriberRow[] | null }>("/event-log/subscribers")
      .then(answer => setSubscribers(answer.subscribers ?? []))
      .catch(() => setSubscribers([]));
  }, [isAdmin]);
  useEffect(loadSubscribers, [loadSubscribers]);

  const description = (name: string) => {
    const key = "eventlog.message." + name;
    const label = t(key);
    return label === key ? name : label;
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
      width: 260,
      value: row => description(row.name),
      render: row => (
        <span className={`studio-pill ${eventTone(row.name)}`} title={row.name}>
          {description(row.name)}
        </span>
      ),
    },
    { key: "user_id", header: t("eventlog.user"), width: 140, value: row => row.username || (row.user_id ? `#${row.user_id}` : "—") },
    {
      key: "data",
      header: t("eventlog.data"),
      width: 220,
      render: row => <LogDetails value={row} />,
    },
    { key: "path", header: t("eventlog.element"), width: 260, value: (row) => row.path || (row.element_id ? `#${row.element_id}` : "") },
    { key: "bundle", header: t("eventlog.bundle"), width: 120, value: row => String(row.data?.bundle ?? "") },
    { key: "site_key", header: t("eventlog.site"), width: 140, value: row => String(row.data?.site_key ?? "") },
    { key: "source", header: t("eventlog.source"), width: 110, value: (row) => row.source ?? "" },
    { key: "origin", header: t("eventlog.origin"), width: 140, value: (row) => (row.origin ? `${row.origin} (${row.depth ?? 0})` : "") },
  ];

  const profile = useColumnProfile("event-log", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: rows.length })}
      head={
        <form className="event-log-filter" onSubmit={event => {
          event.preventDefault();
          const query = logQuery(filter);
          if (query === null) return pushErrorToast(t("eventlog.range_error"));
          if (query === applied) load();
          else setApplied(query);
        }}>
          <StudioSearchInput
            placeholder={t("eventlog.filter_placeholder")}
            aria-label={t("eventlog.filter")}
            clearLabel={t("eventlog.reset")}
            value={filter.name}
            onChange={event => setFilter({ ...filter, name: event.target.value })}
          />
          <StudioSelect
            ariaLabel={t("eventlog.bundle")}
            value={filter.bundle}
            searchable
            options={[
              { value: "", label: t("eventlog.all_bundles") },
              ...bundles.map(key => ({ value: key, label: key })),
            ]}
            onChange={bundle => setFilter({ ...filter, bundle })}
          />
          {(["user", "site"] as const).map(key => {
            const label = t(key === "user" ? "eventlog.actor" : "eventlog." + key);
            return <StudioInput key={key} aria-label={label} placeholder={label} value={filter[key]}
              onChange={event => setFilter({ ...filter, [key]: event.target.value })} />;
          })}
          {(["from", "to"] as const).map(key => (
            <DateTimePicker key={key} mode="date" value={filter[key]}
              ariaLabel={t("eventlog." + key)} placeholder={t("eventlog." + key)}
              onChange={value => setFilter(current => ({ ...current, [key]: value }))} />
          ))}
          <button type="submit">{t("common.apply")}</button>
          <button type="button" className="secondary" onClick={() => {
            setFilter(emptyFilters);
            setApplied("");
          }}>{t("eventlog.reset")}</button>
        </form>
      }
      footerLabel={t("eventlog.title")}
      footerInfo={<ReloadButton onReload={() => { load(); loadSubscribers(); }} />}
      footerActions={
        more ? (
          <button type="button" className="secondary" disabled={loading} onClick={() => load(rows.at(-1)?.id)}>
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
        rowClassName={(row) => (eventTone(row.name) === "is-danger" ? "is-error-row" : undefined)}
        onRowOpen={openElement}
        empty={
          <div className="studio-empty">
            <Icon name="bolt" aria-hidden />
            <strong>{t(applied ? "eventlog.no_results" : "eventlog.none_yet")}</strong>
          </div>
        }
      />
    </AdminWorkspace>
  );
}
