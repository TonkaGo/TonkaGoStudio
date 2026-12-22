// Translation status: pages and snippets without a translation and
// translations whose source has changed since the last check.
import { useCallback, useEffect, useRef, useState } from "react";

import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { Icon } from "../../ui/Icon";
import { ReloadButton } from "../../ui/ReloadButton";
import { StudioButton } from "../../ui/StudioButton";
import { StudioSelect } from "../../ui/StudioSelect";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { useOpenTab } from "../../workspace/tabRoutes";
import {
  confirmTranslation, listTranslationStatus, TRANSLATION_STATES, translationPill,
  type TranslationStatusList, type TranslationStatusRow,
} from "./translationStatus";

export function TranslationStatusTab() {
  const t = useT();
  const openTab = useOpenTab();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [status, setStatus] = useState("");
  const [language, setLanguage] = useState("");
  const [list, setList] = useState<TranslationStatusList | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(0);

  const request = useRef(0);
  const load = useCallback(() => {
    const id = ++request.current;
    setLoading(true);
    void listTranslationStatus({ status, language })
      .then((result) => { if (id === request.current) setList(result); })
      .catch((err) => { if (id === request.current) pushErrorToast(messageOf(err)); })
      .finally(() => { if (id === request.current) setLoading(false); });
  }, [status, language]);

  useEffect(() => {
    load();
    return () => { request.current++; };
  }, [load]);

  const open = (id: number, path: string) => openTab({ kind: "document", title: path, ref: id });
  const confirm = async (row: TranslationStatusRow) => {
    setConfirming(row.document_id);
    try {
      await confirmTranslation(csrfToken ?? "", row);
      useToastStore.getState().push(t("translation_status.confirmed", { path: row.path }), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setConfirming(0);
      load();
    }
  };

  const link = (id: number, path: string) => (
    <button type="button" className="translation-status-link" title={path} onClick={() => open(id, path)}>{path}</button>
  );
  const profile = useColumnProfile<TranslationStatusRow>("translation-status", [
    {
      key: "status", required: true, header: t("common.status"), width: 130, sortValue: (row) => TRANSLATION_STATES.indexOf(row.status),
      render: (row) => <span className={`studio-pill ${translationPill[row.status]}`}>{t("translation_status." + row.status)}</span>,
    },
    { key: "source_path", required: true, header: t("translation_status.source"), width: 230, sortValue: (row) => row.source_path, render: (row) => link(row.source_id, row.source_path) },
    { key: "source_language", header: t("translation_status.source_language"), width: 130, value: (row) => row.source_language.toUpperCase() },
    { key: "language", required: true, header: t("translation_status.language"), width: 110, value: (row) => row.language.toUpperCase() },
    { key: "path", header: t("translation_status.translation"), width: 230, sortValue: (row) => row.path, render: (row) => row.document_id ? link(row.document_id, row.path) : null },
    { key: "source_changed_at", header: t("translation_status.source_changed"), width: 170, sortValue: (row) => row.source_changed_at, render: (row) => new Date(row.source_changed_at).toLocaleString() },
    { key: "checked_at", header: t("translation_status.checked"), width: 170, sortValue: (row) => row.checked_at ?? "", render: (row) => row.checked_at ? new Date(row.checked_at).toLocaleString() : null },
    { key: "checked_by", header: t("translation_status.checked_by"), width: 140, value: (row) => row.checked_by },
  ] satisfies GridColumn<TranslationStatusRow>[]);

  const rows = list?.rows ?? [];
  const count = (state: (typeof TRANSLATION_STATES)[number]) => `${t("translation_status." + state)} (${list?.counts[state] ?? 0})`;
  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: rows.length })}
      head={
        <div className="event-log-filter translation-status-filter">
          <StudioSelect
            ariaLabel={t("common.status")}
            value={status}
            options={[
              { value: "", label: t("translation_status.open") },
              ...TRANSLATION_STATES.map((state) => ({ value: state, label: count(state) })),
            ]}
            onChange={setStatus}
          />
          <StudioSelect
            ariaLabel={t("translation_status.language")}
            value={language}
            options={[
              { value: "", label: t("translation_status.all_languages") },
              ...(list?.languages ?? []).map((code) => ({ value: code, label: code.toUpperCase() })),
            ]}
            onChange={setLanguage}
          />
          {list?.truncated && <span className="hint">{t("translation_status.truncated", { count: rows.length })}</span>}
        </div>
      }
      footerLabel={t("translation_status.title")}
      footerInfo={<ReloadButton onReload={load} />}
      footerActions={<span className="data-grid-status">{t("common.entries_count", { count: rows.length })}</span>}
    >
      <DataGrid
        ariaLabel={t("translation_status.title")}
        rows={rows}
        columns={profile.columns}
        rowKey={(row) => `${row.source_id}:${row.language}`}
        storageKey="translation-status"
        loading={loading}
        rowActions={(row) => row.document_id !== 0 && row.status !== "current" && (
          <StudioButton
            icon="check"
            variant="icon-button"
            disabled={confirming !== 0}
            aria-label={t("translation_status.confirm")}
            title={t("translation_status.confirm")}
            onClick={() => void confirm(row)}
          />
        )}
        empty={
          <div className="studio-empty">
            <Icon name="translate" aria-hidden />
            <strong>{t("translation_status.none")}</strong>
          </div>
        }
      />
    </AdminWorkspace>
  );
}
