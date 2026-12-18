import { useCallback, useEffect, useMemo, useState } from "react";

import { listSites, type DocumentSite } from "../../../api/documents";
import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { Icon } from "../../ui/Icon";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { listLanguages, type Language } from "../../../api/languages";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { ReloadButton } from "../../ui/ReloadButton";
import {
  LinkedElement,
  WebsiteValueEditor,
  draggedLinkID,
  draggedLinkKind,
  isLinkType,
  type WebsiteSettingType,
} from "./WebsiteSettingValue";

interface WebsiteSetting {
  id: number;
  site_id: number | null;
  name: string;
  type: WebsiteSettingType;
  language: string | null;
  value: string;
}

type Row = WebsiteSetting & { draft?: boolean };

const DRAFT_ID = -1;

const emptyDraft = (): Row => ({
  id: DRAFT_ID,
  site_id: null,
  name: "",
  type: "text",
  language: null,
  value: "",
  draft: true,
});

const payloadOf = (row: Row) => ({
  site_id: row.site_id,
  name: row.name.trim(),
  type: row.type,
  language: row.language,
  value: row.value,
});

/**
 * Website-Einstellungen (Verwaltungsbereich): typisierte Werte
 * (Text oder Verknüpfung mit Seite/Asset/Objekt) mit Site-Bezug — lesbar in Templates (.Doc.Website),
 * Controllern und Bundles; die API braucht settings.manage und es
 * gibt keinen öffentlichen Endpunkt. Editierbare Tabelle wie die
 * Weiterleitungen: jede Zelle speichert sofort, neue Einträge
 * entstehen als Entwurfszeile und werden mit dem Namen angelegt.
 */
export function WebsiteSettingsPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [rows, setRows] = useState<WebsiteSetting[]>([]);
  const [draft, setDraft] = useState<Row | null>(null);
  const [sites, setSites] = useState<DocumentSite[]>([]);
  // Only installed (active) languages can be chosen for a setting.
  const [languages, setLanguages] = useState<Language[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focusRequest, setFocusRequest] = useState<{ rowKey: string; columnKey: string; edit?: boolean; nonce: number } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    void apiJson<{ settings: WebsiteSetting[] }>("/website-settings")
      .then((data) => setRows(data.settings))
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => setLoading(false));
    void listSites()
      .then(setSites)
      .catch(() => setSites([]));
    void listLanguages()
      .then(setLanguages)
      .catch(() => setLanguages([]));
  }, []);

  useEffect(load, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => row.name.toLowerCase().includes(needle) || row.value.toLowerCase().includes(needle));
  }, [rows, query]);

  const gridRows: Row[] = draft ? [draft, ...filtered] : filtered;

  const siteOptions = useMemo(
    () => [{ value: "", label: t("redirects.all_sites") }, ...sites.map((site) => ({ value: String(site.id), label: site.name || site.key }))],
    [sites, t],
  );
  const languageOptions = useMemo(
    () => [
      { value: "", label: t("website.language_all") },
      ...languages.filter((language) => language.active).map((language) => ({ value: language.code, label: `${language.name} (${language.code})` })),
    ],
    [languages, t],
  );

  const commit = (row: Row, key: string, value: unknown) => {
    const patch: Partial<Row> = {};
    switch (key) {
      case "site_id": patch.site_id = value === "" ? null : Number(value); break;
      case "language": patch.language = value === "" ? null : String(value); break;
      case "type":
        patch.type = value as Row["type"];
        // A value of another kind (text, or the id of a different
        // element kind) would not fit the new type.
        if (patch.type !== row.type) patch.value = "";
        break;
      case "name": patch.name = String(value ?? "").trim(); break;
      default: patch.value = String(value ?? "");
    }
    return apply(row, { ...patch }, key);
  };

  const apply = async (row: Row, patch: Partial<Row>, key: string) => {
    const next: Row = { ...row, ...patch };
    if (row.draft) {
      if (!next.name) {
        setDraft(next);
        return;
      }
      await apiJson("/website-settings", { method: "POST", body: JSON.stringify(payloadOf(next)) }, csrfToken ?? "");
      setDraft(null);
      useToastStore.getState().push(t("website.saved"), "success");
      load();
      return;
    }
    if (key === "name" && !next.name) throw new Error(t("website.name_required"));
    setRows((current) => current.map((candidate) => (candidate.id === row.id ? next : candidate)));
    try {
      await apiJson(`/website-settings/${row.id}`, { method: "PUT", body: JSON.stringify(payloadOf(next)) }, csrfToken ?? "");
    } catch (err) {
      setRows((current) => current.map((candidate) => (candidate.id === row.id ? row : candidate)));
      throw err;
    }
  };

  // An element dropped from a tree into the value cell links it; a
  // text row switches to the kind of the dropped element.
  const dropLink = async (row: Row, data: DataTransfer) => {
    const kind = draggedLinkKind(Array.from(data.types));
    if (!kind) return;
    const id = draggedLinkID(data, kind);
    if (!id) return;
    try {
      await apply(row, { type: kind, value: String(id) }, "value");
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const addDraft = () => {
    if (!draft) setDraft(emptyDraft());
    setFocusRequest({ rowKey: String(DRAFT_ID), columnKey: "name", edit: true, nonce: Date.now() });
  };

  const removeRows = async (targets: WebsiteSetting[]) => {
    if (targets.length === 0) return;
    const message = targets.length === 1
      ? t("website.confirm_delete", { name: targets[0].name })
      : t("common.confirm_delete_many", { count: targets.length });
    if (!(await uiConfirm(message, { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) return;
    for (const row of targets) {
      try {
        await apiFetch(`/website-settings/${row.id}`, { method: "DELETE" }, csrfToken ?? "");
      } catch (err) {
        pushErrorToast(messageOf(err));
      }
    }
    useToastStore.getState().push(t("website.deleted"), "success");
    setSelected(new Set());
    load();
  };

  const allColumns: GridColumn<Row>[] = [
    {
      key: "type",
      header: t("website.type"),
      width: 120,
      type: "select",
      editable: true,
      options: [
        { value: "text", label: t("website.type_text") },
        { value: "document", label: t("website.type_document") },
        { value: "asset", label: t("website.type_asset") },
        { value: "object", label: t("website.type_object") },
      ],
    },
    { key: "name", required: true, header: t("website.name"), width: 220, editable: true, mono: true, placeholder: t("website.name") },
    {
      key: "language",
      header: t("website.language"),
      width: 160,
      type: "select",
      editable: true,
      options: languageOptions,
      value: (row) => row.language ?? "",
      render: (row) => (row.language ? row.language : <span className="data-grid-placeholder">{t("website.language_all")}</span>),
    },
    {
      key: "value",
      header: t("website.value"),
      width: 360,
      editable: true,
      editor: (props) => <WebsiteValueEditor {...props} />,
      render: (row) => (isLinkType(row.type) ? <LinkedElement kind={row.type} value={row.value} /> : row.value || null),
      placeholder: t("website.value"),
      drop: {
        accepts: (_row, types) => draggedLinkKind(types) !== null,
        onDrop: dropLink,
      },
    },
    { key: "site_id", header: t("redirects.source_site"), width: 160, type: "select", editable: true, options: siteOptions, value: (row) => (row.site_id === null ? "" : String(row.site_id)) },
  ];

  const selectedRows = rows.filter((row) => selected.has(String(row.id)));

  const profile = useColumnProfile("website-settings", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: rows.length })}
      search={
        <StudioSearchInput
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={t("redirects.search_placeholder")}
          aria-label={t("redirects.search_placeholder")}
          clearLabel={t("redirects.search_placeholder")}
        />
      }
      footerLabel={t("website.title")}
      footerInfo={
        <>
          <button type="button" onClick={addDraft}>
            <Icon name="add" aria-hidden /> {t("website.new")}
          </button>
          <ReloadButton onReload={load} />
          <span className="data-grid-status">{t("website.drop_hint_footer")}</span>
        </>
      }
      footerActions={
        <>
          {selectedRows.length > 0 && (
            <button type="button" className="danger" onClick={() => void removeRows(selectedRows)}>
              <Icon name="delete" aria-hidden /> {t("common.delete_selected", { count: selectedRows.length })}
            </button>
          )}
          <span className="data-grid-status">{t("common.entries_count", { count: filtered.length })}</span>
        </>
      }
    >
      <DataGrid
        ariaLabel={t("website.title")}
        rows={gridRows}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        storageKey="website-settings"
        loading={loading}
        onCellCommit={commit}
        focusRequest={focusRequest}
        rowClassName={(row) => (row.draft ? "is-draft" : undefined)}
        selection={{ selected, onChange: setSelected }}
        empty={
          <div className="studio-empty">
            <Icon name="tune" aria-hidden />
            <strong>{t("website.none")}</strong>
            <button type="button" className="primary" onClick={addDraft}>
              <Icon name="add" aria-hidden /> {t("website.new")}
            </button>
          </div>
        }
        rowActions={(row) =>
          row.draft ? (
            <button type="button" className="icon-button" aria-label={t("common.cancel")} title={t("common.cancel")} onClick={() => setDraft(null)}>
              <Icon name="close" aria-hidden />
            </button>
          ) : (
            <button type="button" className="icon-button danger" aria-label={t("common.delete")} title={t("common.delete")} onClick={() => void removeRows([row])}>
              <Icon name="delete" aria-hidden />
            </button>
          )
        }
      />
    </AdminWorkspace>
  );
}
