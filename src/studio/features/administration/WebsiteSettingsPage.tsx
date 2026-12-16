import { useCallback, useEffect, useState } from "react";

import { listSites, type DocumentSite } from "../../../api/documents";
import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { Icon } from "../../ui/Icon";
import { SiteSelect } from "../../ui/SiteSelect";
import { StudioInput, StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { listLanguages, type Language } from "../../../api/languages";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";

interface WebsiteSetting {
  id: number;
  site_id: number | null;
  name: string;
  type: "text" | "document";
  language: string | null;
  value: string;
}

type Draft = Omit<WebsiteSetting, "id"> & { id: number | null };

const emptyDraft = (): Draft => ({
  id: null,
  site_id: null,
  name: "",
  type: "text",
  language: null,
  value: "",
});

const draftOf = (row: WebsiteSetting): Draft => ({ ...row, id: row.id });

/**
 * Website-Einstellungen (Verwaltungsbereich): typisierte Werte
 * (Text/Dokument) mit Site-Bezug — lesbar in Templates (.Doc.Website),
 * Controllern und Bundles; die API braucht settings.manage und es
 * gibt keinen öffentlichen Endpunkt. Tabelle wie die
 * Weiterleitungen: eine Zeile gleichzeitig editierbar.
 */
export function WebsiteSettingsPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [rows, setRows] = useState<WebsiteSetting[]>([]);
  const [sites, setSites] = useState<DocumentSite[]>([]);
  // Only installed (active) languages can be chosen for a setting.
  const [languages, setLanguages] = useState<Language[]>([]);
  const installedLanguages = languages.filter((language) => language.active);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void apiJson<{ settings: WebsiteSetting[] }>("/website-settings")
      .then((data) => setRows(data.settings))
      .catch((err) => pushErrorToast(messageOf(err)));
    void listSites()
      .then(setSites)
      .catch(() => setSites([]));
    void listLanguages()
      .then(setLanguages)
      .catch(() => setLanguages([]));
  }, []);

  useEffect(load, [load]);

  const filtered = rows.filter((row) => {
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    return row.name.toLowerCase().includes(needle) || row.value.toLowerCase().includes(needle);
  });

  const saveRow = async () => {
    if (!editing || busy) return;
    if (!editing.name.trim()) {
      pushErrorToast(t("website.name_required"));
      return;
    }
    setBusy(true);
    try {
      const method = editing.id === null ? "POST" : "PUT";
      const path = editing.id === null ? "/website-settings" : `/website-settings/${editing.id}`;
      await apiJson(path, { method, body: JSON.stringify({ ...editing, name: editing.name.trim() }) }, csrfToken ?? "");
      useToastStore.getState().push(t("website.saved"), "success");
      setEditing(null);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: WebsiteSetting) => {
    if (!(await uiConfirm(t("website.confirm_delete", { name: row.name })))) return;
    try {
      await apiFetch(`/website-settings/${row.id}`, { method: "DELETE" }, csrfToken ?? "");
      useToastStore.getState().push(t("website.deleted"), "success");
      if (editing?.id === row.id) setEditing(null);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const rowCells = (row: WebsiteSetting | null, draft: Draft | null) => {
    const isEditing = draft !== null;
    const view = draft === null ? (row as WebsiteSetting) : null;
    const change = (patch: Partial<Draft>) => {
      if (draft) setEditing({ ...draft, ...patch });
    };
    return (
      <>
        <td>
          {isEditing ? (
            <StudioSelect
              value={draft.type}
              onChange={(next) => change({ type: next as Draft["type"] })}
              options={[
                { value: "text", label: t("website.type_text") },
                { value: "document", label: t("website.type_document") },
              ]}
            />
          ) : (
            view!.type === "document" ? t("website.type_document") : t("website.type_text")
          )}
        </td>
        <td>
          {isEditing ? (
            <StudioInput value={draft.name} onChange={(event) => change({ name: event.target.value })} required />
          ) : (
            <code>{view!.name}</code>
          )}
        </td>
        <td>
          {isEditing ? (
            <div className="website-language-field">
              {installedLanguages.length === 0 ? (
                <p className="hint">{t("website.language_none")}</p>
              ) : (
                <LanguagePicker
                  value={draft.language ?? ""}
                  onChange={(code) => change({ language: code === "" ? null : code })}
                  languages={installedLanguages}
                  presets={[]}
                  ariaLabel={t("website.language")}
                />
              )}
              {draft.language && (
                <button type="button" className="linklike" onClick={() => change({ language: null })}>
                  {t("website.language_all")}
                </button>
              )}
            </div>
          ) : (
            view!.language ?? ""
          )}
        </td>
        <td>
          {isEditing ? (
            <StudioInput
              value={draft.value}
              placeholder={draft.type === "document" ? t("website.document_id_hint") : ""}
              onChange={(event) => change({ value: event.target.value })}
            />
          ) : (
            <span>{view!.value}{view!.type === "document" ? ` (${t("website.document_id")})` : ""}</span>
          )}
        </td>
        <td>
          {isEditing ? (
            <SiteSelect sites={sites} value={draft.site_id} onChange={(siteId) => change({ site_id: siteId })} />
          ) : (
            siteNameOf(view!.site_id, sites)
          )}
        </td>
        <td>
          {isEditing ? (
            <div className="redirects-row-actions">
              <button type="button" className="primary" disabled={busy} onClick={() => void saveRow()} aria-label={t("common.save")}>
                <Icon name="check" aria-hidden />
              </button>
              <button type="button" onClick={() => setEditing(null)} aria-label={t("common.cancel")}>
                <Icon name="close" aria-hidden />
              </button>
            </div>
          ) : (
            <div className="redirects-row-actions">
              <button type="button" className="icon-button" aria-label={t("common.edit")} onClick={() => setEditing(draftOf(row!))}>
                <Icon name="edit" aria-hidden />
              </button>
              <button type="button" className="icon-button" aria-label={t("common.delete")} onClick={() => void remove(row!)}>
                <Icon name="delete" aria-hidden />
              </button>
            </div>
          )}
        </td>
      </>
    );
  };


  return (
    <AdminWorkspace
        title={t("website.title")}
        actions={
          <button type="button" onClick={() => setEditing(emptyDraft())} disabled={editing !== null}>
            <Icon name="add" aria-hidden /> {t("website.new")}
          </button>
        }
        search={
          <StudioSearchInput
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={t("redirects.search_placeholder")}
            aria-label={t("redirects.search_placeholder")}
          />
        }
      >
      <table className="redirects-table">
          <thead>
            <tr>
              <th>{t("website.type")}</th>
              <th>{t("website.name")}</th>
              <th>{t("website.language")}</th>
              <th>{t("website.value")}</th>
              <th>{t("redirects.source_site")}</th>
              <th>{t("redirects.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {editing !== null && editing.id === null && (
              <tr className="redirects-row-new">{rowCells(null, editing)}</tr>
            )}
            {filtered.length === 0 && (editing === null || editing.id !== null) && (
              <tr>
                <td colSpan={6} className="tree-empty">
                  {t("website.none")}
                </td>
              </tr>
            )}
            {filtered.map((row) => (
              <tr key={row.id}>{rowCells(row, editing?.id === row.id ? editing : null)}</tr>
            ))}
          </tbody>
        </table>
    </AdminWorkspace>
  );
}

function siteNameOf(id: number | null, sites: DocumentSite[]) {
  if (id === null) return "";
  const site = sites.find((candidate) => candidate.id === id);
  return site ? site.name || site.key : String(id);
}
