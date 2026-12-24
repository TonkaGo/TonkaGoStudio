// Error log for administrators: warnings and errors of the server. Equal
// messages of a day share one row with a counter.
import { useCallback, useEffect, useRef, useState } from "react";

import { apiJson } from "../../../api/client";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { LoadMore } from "../../ui/LoadMore";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { Icon } from "../../ui/Icon";
import { LogFooterTools } from "./LogFooterTools";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { pushErrorToast } from "../../ui/toastStore";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { LogDetails } from "./LogDetails";
import { logQuery } from "./eventLog";

interface ErrorRow {
  id: number;
  level: "error" | "warning";
  message: string;
  source?: string;
  details?: Record<string, string | number | boolean>;
  count: number;
  first_seen: string;
  last_seen: string;
}

const PAGE = 200;
const emptyFilters = { search: "", level: "", origin: "", from: "", to: "" };

async function readPage(query: string, last?: ErrorRow, signal?: AbortSignal) {
  const params = new URLSearchParams(query);
  params.set("limit", String(PAGE));
  if (last) {
    params.set("before", last.last_seen);
    params.set("before_id", String(last.id));
  }
  const { errors, bundles } = await apiJson<{ errors: ErrorRow[] | null; bundles?: string[] }>(`/error-log?${params}`, { signal });
  return { list: errors ?? [], bundles };
}

export function ErrorLogTab() {
  const t = useT();
  const [rows, setRows] = useState<ErrorRow[]>([]);
  const [bundles, setBundles] = useState<string[] | null>(null);
  const [filter, setFilter] = useState(emptyFilters);
  const [applied, setApplied] = useState("");
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);

  const request = useRef(0);
  const load = useCallback((last?: ErrorRow) => {
    const id = ++request.current;
    if (!last) {
      setRows([]);
      setMore(false);
    }
    setLoading(true);
    void readPage(applied, last)
      .then(({ list, bundles }) => {
        if (id !== request.current) return;
        if (!last) setBundles(bundles ?? null);
        setRows(current => last ? [...current, ...list] : list);
        setMore(list.length === PAGE);
      })
      .catch(err => { if (id === request.current) pushErrorToast(messageOf(err)); })
      .finally(() => { if (id === request.current) setLoading(false); });
  }, [applied]);

  useEffect(() => {
    load();
    return () => { request.current++; };
  }, [load]);

  const detail = (row: ErrorRow, ...keys: string[]) =>
    keys.map(key => row.details?.[key]).filter(value => value !== undefined).join(" · ");

  const profile = useColumnProfile<ErrorRow>("error-log", [
    { key: "last_seen", header: t("errorlog.last_seen"), width: 170, sortValue: row => row.last_seen, render: row => new Date(row.last_seen).toLocaleString() },
    {
      key: "level", header: t("errorlog.level"), width: 110, sortValue: row => row.level,
      render: row => <span className={`studio-pill ${row.level === "error" ? "is-danger" : "is-warning"}`}>{t("errorlog." + row.level)}</span>,
    },
    { key: "message", required: true, header: t("errorlog.message"), width: 320, value: row => row.message },
    { key: "count", header: t("errorlog.count"), width: 90, sortValue: row => row.count, render: row => row.count.toLocaleString() },
    { key: "cause", header: t("errorlog.cause"), width: 220, value: row => detail(row, "error_type", "error_code") },
    { key: "area", header: t("errorlog.area"), width: 260, value: row => detail(row, "bundle", "job", "operation", "route") },
    { key: "details", header: t("eventlog.data"), width: 220, render: row => <LogDetails value={row} /> },
    { key: "source", header: t("errorlog.source"), width: 200, value: row => row.source ?? "" },
    { key: "first_seen", header: t("errorlog.first_seen"), width: 170, sortValue: row => row.first_seen, render: row => new Date(row.first_seen).toLocaleString() },
  ] satisfies GridColumn<ErrorRow>[]);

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
            placeholder={t("errorlog.search")}
            aria-label={t("errorlog.search")}
            clearLabel={t("eventlog.reset")}
            value={filter.search}
            onChange={event => setFilter({ ...filter, search: event.target.value })}
          />
          <StudioSelect
            ariaLabel={t("errorlog.level")}
            value={filter.level}
            options={[
              { value: "", label: t("errorlog.all_levels") },
              { value: "error", label: t("errorlog.error") },
              { value: "warning", label: t("errorlog.warning") },
            ]}
            onChange={level => setFilter({ ...filter, level })}
          />
          {bundles && (
            <StudioSelect
              ariaLabel={t("errorlog.origin")}
              value={filter.origin}
              searchable={bundles.length > 8}
              options={[
                { value: "", label: t("errorlog.all_origins") },
                { value: "system", label: t("errorlog.system") },
                ...bundles.map(key => ({ value: "bundle:" + key, label: "Bundle · " + key })),
              ]}
              onChange={origin => setFilter({ ...filter, origin })}
            />
          )}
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
      footerLabel={t("errorlog.title")}
      footerInfo={
        <LogFooterTools
          name="error-log"
          columns={profile.columns}
          disabled={loading || rows.length === 0}
          onReload={() => load()}
          pageSize={PAGE}
          readPage={async (last, signal) => (await readPage(applied, last, signal)).list}
        />
      }
      footerActions={<span className="data-grid-status">{t("common.entries_count", { count: rows.length })}</span>}
    >
      <DataGrid
        ariaLabel={t("errorlog.title")}
        rows={rows}
        columns={profile.columns}
        rowKey={row => String(row.id)}
        storageKey="error-log"
        loading={loading}
        rowClassName={row => (row.level === "error" ? "is-error-row" : undefined)}
        empty={
          <div className="studio-empty">
            <Icon name="error" aria-hidden />
            <strong>{t(applied ? "errorlog.no_results" : "errorlog.none_yet")}</strong>
          </div>
        }
      />
      <LoadMore more={more} loading={loading} cursor={rows.at(-1)?.id} onLoad={() => load(rows.at(-1))} />
    </AdminWorkspace>
  );
}
