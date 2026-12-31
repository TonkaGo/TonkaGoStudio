// Dialog for a new page, folder, link or email.
import { useEffect, useState } from "react";

import { createDocument, listSites } from "../../api/documents";
import { listLanguages, type Language } from "../../api/languages";
import { useAuthStore } from "../auth/authStore";
import { useT } from "../i18n";
import { LanguagePicker } from "../ui/LanguagePicker";
import { Modal } from "../ui/Modal";
import { StudioSelect } from "../ui/StudioSelect";
import { useOpenTab } from "../workspace/tabRoutes";
import { notifyTreeChanged } from "./SidebarSection";
import { StudioInput } from "../ui/StudioFormElements";
import { StudioButton } from "../ui/StudioButton";

// CreateDocumentModal is the "Anlegen" flow of the document tree: the
// type comes from the context-menu entry (editor-style). The dialog
// asks for the key (required), the title and the navigation name; it
// can also seed the SEO title (feeds the template .Doc.Title and the
// settings sidebar). For root nodes it also asks for the site.
export function CreateDocumentModal({ parentID, parentPath, parentLanguage, siteID, initialKind, onClose }: { parentID: number | null; parentPath?: string; parentLanguage?: string; siteID: number; initialKind: string | null; onClose: () => void }) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [sites, setSites] = useState<{ id: number; name: string; key: string; default_language?: string }[]>([]);
  const [selectedSite, setSelectedSite] = useState(siteID || 1);
  const kind = initialKind ?? "document";
  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [navName, setNavName] = useState("");
  const [language, setLanguage] = useState(parentLanguage ?? "");
  const [languages, setLanguages] = useState<Language[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void listLanguages()
      .then((loaded) => setLanguages(loaded.filter((entry) => entry.active)))
      .catch(() => setLanguages([]));
    if (parentID === null) {
      void listSites()
        .then((rows) => {
          setSites(rows);
          if (rows.length > 0 && rows.some((row) => row.id === siteID)) {
            setSelectedSite(siteID);
          } else if (rows.length > 0) {
            setSelectedSite(rows[0].id);
          }
        })
        .catch(() => setSites([]));
    }
  }, [parentID, siteID]);

  // Default the language: parent page first, then the selected
  // site's default (root creation); the server inherits the same
  // way when nothing is chosen.
  useEffect(() => {
    if (language) return;
    if (parentLanguage) {
      setLanguage(parentLanguage);
      return;
    }
    const site = sites.find((row) => row.id === selectedSite);
    if (site?.default_language) setLanguage(site.default_language);
  }, [language, parentLanguage, selectedSite, sites]);

  const labels: Record<string, string> = {
    page: t("tree.kind_page"),
    document: t("tree.kind_page"),
    snippet: t("tree.kind_snippet"),
    link: t("tree.kind_link"),
    folder: t("tree.kind_folder"),
    email: t("tree.kind_email"),
  };

  const create = async () => {
    if (!key.trim()) {
      setError(t("tree.name_required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Title/navigation ride along in the create call so the page
      // is complete in one step (no follow-up settings write).
      const created = await createDocument(csrfToken ?? "", {
        site_id: parentID === null ? selectedSite : siteID,
        parent_id: parentID,
        key: key.trim(),
        type: kind,
        language,
        seo_title: title.trim(),
        nav_name: navName.trim() || title.trim(),
      });
      notifyTreeChanged();
      openTab({ kind: "document", title: created.path || created.key, ref: created.id });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("tree.create_failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t("tree.create_title", { kind: labels[kind] })} onClose={onClose} dismissOnBackdrop={false} className="modal-form" footer={
      <>
        <StudioButton onClick={onClose}>{t("common.cancel")}</StudioButton>
        <StudioButton variant="primary" disabled={busy || !key.trim()} onClick={() => void create()}>
          {t("tree.create_and_open")}
        </StudioButton>
      </>
    }>
        {parentID === null && sites.length > 0 && (
          <label className="field">
            <span>Site</span>
            <StudioSelect
              value={String(selectedSite)}
              options={sites.map((site) => ({ value: String(site.id), label: `${site.name} (${site.key})` }))}
              onChange={(value) => setSelectedSite(Number(value))}
            />
          </label>
        )}
        <label className="field">
          <span>{t("languages.pick_language")}</span>
          <LanguagePicker
            value={language}
            onChange={setLanguage}
            languages={languages}
            presets={[]}
            ariaLabel={t("languages.pick_language")}
          />
        </label>
        <label className="field">
          <span>{t("tree.name_key")} *</span>
          <StudioInput
            autoFocus
            data-modal-autofocus
            required
            value={key}
            onChange={(event) => setKey(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void create();
              }
            }}
            placeholder={t("tree.key_example")}
          />
        </label>
        <label className="field">
          <span>{t("documents.seo_title")}</span>
          <StudioInput
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void create();
              }
            }}
          />
        </label>
        <label className="field">
          <span>{t("documents.nav_name")}</span>
          <StudioInput
            value={navName}
            onChange={(event) => setNavName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void create();
              }
            }}
          />
        </label>
        {parentPath && key.trim() && (
          <p className="hint">{parentPath.endsWith("/") ? `${parentPath}${key.trim()}` : `${parentPath}/${key.trim()}`}</p>
        )}
        {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
