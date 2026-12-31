// Translation status: pages and snippets without a translation and
// translations whose source has changed since the last check. A missing
// translation is linked by picking a page or dropping it from the tree.
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "../../../api/client";
import { getDocument, linkDocumentTranslation, unlinkDocumentTranslation } from "../../../api/documents";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { uiConfirm } from "../../ui/dialogs";
import { DRAG_TYPES, ElementSelector } from "../../ui/ElementSelector";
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
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<TranslationStatusRow | null>(null);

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
  const run = async (action: () => Promise<void>, message: string) => {
    setBusy(true);
    try {
      await action();
      useToastStore.getState().push(message, "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
      load();
    }
  };
  const confirm = (row: TranslationStatusRow) =>
    run(() => confirmTranslation(csrfToken ?? "", row), t("translation_status.confirmed", { path: row.path }));
  const linkPage = (row: TranslationStatusRow, id: number) => run(async () => {
    const page = await getDocument(id);
    // The server accepts every other language; the row asks for one.
    if (page.language !== row.language) {
      throw new Error(t("translation_status.wrong_language", { path: page.path, language: (page.language || "—").toUpperCase(), wanted: row.language.toUpperCase() }));
    }
    try {
      await linkDocumentTranslation(csrfToken ?? "", row.source_id, id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) throw new Error(t("translation_status.already_linked", { path: page.path }));
      throw err;
    }
  }, t("translation_status.linked", { path: row.source_path }));
  const unlink = async (row: TranslationStatusRow) => {
    const question = t("translation_status.unlink_confirm", { source: row.source_path, path: row.path });
    if (!(await uiConfirm(question, { title: t("documents.unlink"), confirmLabel: t("documents.unlink") }))) return;
    await run(() => unlinkDocumentTranslation(csrfToken ?? "", row.source_id, row.document_id), t("translation_status.unlinked", { path: row.path }));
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
    {
      key: "path", required: true, header: t("translation_status.translation"), width: 260, sortValue: (row) => row.path,
      render: (row) => row.document_id ? link(row.document_id, row.path) : (
        <button type="button" className="translation-status-link is-missing" disabled={busy} onClick={() => setPicking(row)}>{t("translation_status.drop_hint")}</button>
      ),
      drop: {
        accepts: (row, types) => !busy && row.document_id === 0 && types.includes(DRAG_TYPES.document),
        onDrop: (row, data) => {
          const id = Number(data.getData(DRAG_TYPES.document));
          if (Number.isSafeInteger(id) && id > 0) return linkPage(row, id);
        },
      },
    },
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
      footerInfo={<><ReloadButton onReload={load} /><span className="data-grid-status">{t("translation_status.hint")}</span></>}
      footerActions={<span className="data-grid-status">{t("common.entries_count", { count: rows.length })}</span>}
    >
      <DataGrid
        ariaLabel={t("translation_status.title")}
        rows={rows}
        columns={profile.columns}
        rowKey={(row) => `${row.source_id}:${row.language}`}
        storageKey="translation-status"
        loading={loading}
        rowActions={(row) => row.document_id === 0 ? (
          <StudioButton
            icon="add_link"
            variant="icon-button"
            disabled={busy}
            aria-label={t("documents.translation_link_existing")}
            title={t("documents.translation_link_existing")}
            onClick={() => setPicking(row)}
          />
        ) : (
          <>
            {row.status !== "current" && (
              <StudioButton
                icon="check"
                variant="icon-button"
                disabled={busy}
                aria-label={t("translation_status.confirm")}
                title={t("translation_status.confirm")}
                onClick={() => void confirm(row)}
              />
            )}
            <StudioButton
              icon="link_off"
              variant="icon-button"
              disabled={busy}
              aria-label={t("documents.unlink")}
              title={t("documents.unlink")}
              onClick={() => void unlink(row)}
            />
          </>
        )}
        empty={
          <div className="studio-empty">
            <Icon name="translate" aria-hidden />
            <strong>{t("translation_status.none")}</strong>
          </div>
        }
      />
      {picking && (
        <ElementSelector
          open
          kinds={["document"]}
          filters={{ types: { document: [picking.type] } }}
          title={t("translation_status.pick", { source: picking.source_path, language: picking.language.toUpperCase() })}
          onClose={() => setPicking(null)}
          onPick={(_kind, id) => {
            setPicking(null);
            void linkPage(picking, id);
          }}
        />
      )}
    </AdminWorkspace>
  );
}
