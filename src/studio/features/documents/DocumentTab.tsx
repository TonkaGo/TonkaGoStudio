// Document tab of the TonkaGo-Studio with section navigation, inline
// preview, editable layout, and collapsible document settings.
import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "../../../api/client";
import { getAsset, type Asset } from "../../../api/assets";
import {
  getDocument,
  listDocumentAreas,
  listDocumentTranslations,
  listDocumentVersions,
  linkDocumentTranslation,
  publishDocument,
  restoreDocumentVersion,
  unlinkDocumentTranslation,
  updateDocumentSettings,
  type Document,
  type DocumentVersion,
} from "../../../api/documents";
import { IframeLayoutEditor, type BrickTypeView, type IframeLayoutEditorHandle } from "./IframeLayoutEditor";
import { useAuthStore } from "../../auth/authStore";
import { useTabsStore } from "../../workspace/tabsStore";
import { messageOf } from "../../shared/messages";
import { ElementExtras, type ExtrasSection } from "../../ElementExtras";
import { ElementSelector } from "../../ui/ElementSelector";
import { useEditLock } from "../../useEditLock";
import { EditLockBanner } from "../../EditLockBanner";
import { WorkflowStatus } from "../../shared/WorkflowStatus";
import { SectionSubnav } from "../../ui/SectionSubnav";
import { Icon } from "../../ui/Icon";
import { ActionFooter } from "../../ui/ActionFooter";
import { uiConfirm } from "../../ui/dialogs";
import { createAutosaveQueue } from "./autosaveQueue";

// Link target modes of a link document (editor-style): external URL,
// mailto: address or an internal reference to a document/asset by ID —
// internal targets resolve at read time so moves keep URLs alive.
type LinkMode = "url" | "mailto" | "document" | "asset";

interface Props {
  documentId: number;
}

type DocumentPanel = "edit" | "preview" | "eigenschaften" | "versionen" | ExtrasSection | "workflow";
type PreviewDevice = "mobile-landscape" | "mobile-portrait" | "tablet" | "desktop";

class EditableValidationError extends Error {}

const DEFAULT_TEMPLATE = "site/pages/default.html";
const PREVIEW_DEVICES: { key: PreviewDevice; label: string; title: string }[] = [
  { key: "mobile-landscape", label: "Mobil quer", title: "Mobil quer (844 × 390)" },
  { key: "mobile-portrait", label: "Mobil hochformat", title: "Mobil hochformat (390 × 844)" },
  { key: "tablet", label: "Tablet", title: "Tablet (768 × 1024)" },
  { key: "desktop", label: "Desktop", title: "Desktop – verfügbare Breite" },
];

// DocumentSettings is the settings form state of a document tab (SEO,
// Navigation, Template, the link target of link documents and the mail
// envelope of email documents).
interface DocumentSettings {
  template: string;
  language: string;
  seo_title: string;
  seo_description: string;
  seo_canonical: string;
  seo_robots: string;
  nav_name: string;
  nav_title: string;
  nav_hidden: boolean;
  link_target: string;
  link_document_id: number | null;
  link_asset_id: number | null;
  email_subject: string;
  email_from: string;
  email_to: string;
  email_reply_to: string;
}

const emptySettings = (template = DEFAULT_TEMPLATE): DocumentSettings => ({
  template,
  language: "de",
  seo_title: "",
  seo_description: "",
  seo_canonical: "",
  seo_robots: "",
  nav_name: "",
  nav_title: "",
  nav_hidden: false,
  link_target: "",
  link_document_id: null,
  link_asset_id: null,
  email_subject: "",
  email_from: "",
  email_to: "",
  email_reply_to: "",
});

export function DocumentTab({ documentId }: Props) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const tabKey = `document:${documentId}`;
  const setDirty = useTabsStore((state) => state.setDirty);
  const isDirty = useTabsStore((state) => state.tabs.some((tab) => tab.key === tabKey && tab.dirty));
  const { foreignHolder, takeover } = useEditLock("document", documentId);

  const [document, setDocument] = useState<Document | null>(null);
  const [activePanel, setActivePanel] = useState<DocumentPanel>("edit");
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [settingsSection, setSettingsSection] = useState("content");
  const [brickArea, setBrickArea] = useState("");
  const [brickInsertError, setBrickInsertError] = useState<string | null>(null);
  const editorRef = useRef<IframeLayoutEditorHandle>(null);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>("desktop");
  const [settings, setSettings] = useState<DocumentSettings>(emptySettings());
  // Flat editables placed by the page template ({{ .Doc.Input ... }}):
  // name → row with type and data; the iframe editor patches them.
  const [flatEditables, setFlatEditables] = useState<Record<string, { name: string; type: string; data: Record<string, unknown> }>>({});
  const [areas, setAreas] = useState<string[]>(["content"]);
  const [brickTypes, setBrickTypes] = useState<BrickTypeView[]>([]);
  const [pageTemplates, setPageTemplates] = useState<{ name: string; label: string }[]>([]);
  const [emailTemplates, setEmailTemplates] = useState<{ name: string; label: string }[]>([]);

  // Selectable page templates come from the active theme (editor
  // style); the current value stays selectable even when the theme
  // no longer provides it.
  useEffect(() => {
    apiFetch("/document-templates")
      .then((response) => response.json())
      .then((body: { name: string; label: string }[]) => setPageTemplates(body ?? []))
      .catch(() => setPageTemplates([]));
  }, []);
  useEffect(() => {
    apiFetch("/email-templates")
      .then((response) => response.json())
      .then((body: { name: string; label: string }[]) => setEmailTemplates(body))
      .catch((err) => setError(messageOf(err)));
  }, []);
  // The brick registry lives on disk server-side; the studio reads it
  // through the API (extension labels drive the toolbars).
  useEffect(() => {
    apiFetch("/bricks")
      .then((response) => response.json())
      .then((body: BrickTypeView[]) => setBrickTypes(body ?? []))
      .catch(() => setBrickTypes([]));
  }, []);
  const [areaData, setAreaData] = useState<Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }>>({});
  const [error, setError] = useState<string | null>(null);
  const [editableValidationError, setEditableValidationError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [emailBodyDirty, setEmailBodyDirty] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // AutoSave (editor-style): edit changes reach the server draft after
  // a short debounce; identical content is skipped server-side by the
  // version content hash. The first payload write after loading is
  // suppressed so a fresh open never creates a no-op save.
  const loadedForRef = useRef<number>(0);
  const editableRevisionRef = useRef(0);
  const committedRevisionRef = useRef(0);
  const manualWritesRef = useRef(0);
  const settingsRevisionRef = useRef(0);
  const savedSettingsRevisionRef = useRef(0);
  const csrfRef = useRef(csrfToken);
  csrfRef.current = csrfToken;
  const autoSaveQueueRef = useRef<ReturnType<typeof createAutosaveQueue<{ payload: string; revision: number }>> | null>(null);

  useEffect(() => {
    const queue = createAutosaveQueue(
      async ({ payload, revision }: { payload: string; revision: number }) => {
        if (revision <= committedRevisionRef.current) return;
        await apiFetch(`/documents/${documentId}/save`, { method: "POST", body: payload }, csrfRef.current ?? "");
        committedRevisionRef.current = Math.max(committedRevisionRef.current, revision);
      },
      ({ revision }) => {
        if (manualWritesRef.current === 0 && revision === editableRevisionRef.current && settingsRevisionRef.current === savedSettingsRevisionRef.current) {
          setDirty(tabKey, false);
        }
      },
      (err) => setError(`Automatisches Speichern fehlgeschlagen: ${messageOf(err)}`),
    );
    autoSaveQueueRef.current = queue;
    return () => {
      queue.dispose();
      if (autoSaveQueueRef.current === queue) autoSaveQueueRef.current = null;
    };
  }, [documentId, setDirty, tabKey]);

  // buildEditablesPayload serializes the brick areas plus the template
  // placed flat editables for save and publish.
  const buildEditablesPayload = () => {
    const editables = Object.entries(areaData).map(([name, content]) => ({
      name,
      type: "block",
      data: JSON.stringify(content),
    }));
    for (const flat of Object.values(flatEditables)) {
      editables.push({ name: flat.name, type: flat.type, data: JSON.stringify(flat.data) });
    }
    for (const field of editorRef.current?.numericDefaults() ?? []) {
      if (!flatEditables[field.name]) {
        editables.push({ name: field.name, type: field.type, data: JSON.stringify(field.data) });
      }
    }
    return editables;
  };

  // patchFlatEditable merges one field change from the iframe editor.
  const patchFlatEditable = (name: string, type: string, patch: Record<string, unknown>) => {
    editableRevisionRef.current++;
    setFlatEditables((current) => {
      const existing = current[name];
      const row = existing ?? { name, type, data: {} };
      return { ...current, [name]: { ...row, type, data: { ...row.data, ...patch } } };
    });
    setDirty(tabKey, true);
    setEditableValidationError(editorRef.current?.validateEditables(false) ?? null);
  };

  const invalidFlatEditable = (name: string) => {
    editableRevisionRef.current++;
    setDirty(tabKey, true);
    setEditableValidationError(`Ungültiger Wert in „${name}“.`);
  };

  // changeAreaData receives the next brick areas from the layout editor
  // (structural operations and inline field inputs) and marks the tab
  // dirty.
  const changeAreaData = (next: Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }>) => {
    editableRevisionRef.current++;
    setAreaData(next);
    setDirty(tabKey, true);
  };

  const refreshDocument = useCallback(async (isCurrent?: () => boolean) => {
    setError(null);
    const loaded = await getDocument(documentId, { workingEditables: true });
    if (isCurrent && !isCurrent()) return;
    setDocument(loaded);
    setSettings({
      ...emptySettings(loaded.template || DEFAULT_TEMPLATE),
      language: loaded.language || "de",
      seo_title: loaded.seo_title || "",
      seo_description: loaded.seo_description || "",
      seo_canonical: loaded.seo_canonical || "",
      seo_robots: loaded.seo_robots || "",
      nav_name: loaded.nav_name || "",
      nav_title: loaded.nav_title || "",
      nav_hidden: loaded.nav_hidden ?? false,
      link_target: loaded.link_target || "",
      link_document_id: loaded.link_document_id ?? null,
      link_asset_id: loaded.link_asset_id ?? null,
      email_subject: loaded.email_subject ?? "",
      email_from: loaded.email_from ?? "",
      email_to: loaded.email_to ?? "",
      email_reply_to: loaded.email_reply_to ?? "",
    });
    const flats: Record<string, { name: string; type: string; data: Record<string, unknown> }> = {};
    for (const editable of loaded.editables) {
      if (editable.name.startsWith("areas:")) {
        continue;
      }
      // Unwrap legacy double-encoded editable rows.
      let data = editable.data as unknown;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          data = null;
        }
      }
      flats[editable.name] = {
        name: editable.name,
        type: editable.type,
        data: data && typeof data === "object" ? (data as Record<string, unknown>) : {},
      };
    }
    setFlatEditables(flats);
    setEmailBodyDirty(false);

    void listDocumentAreas(loaded.template || "")
      .then((body) => setAreas(body.areas ?? ["content"]))
      .catch(() => setAreas(["content"]));

    const stored: Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }> = {};
    for (const editable of loaded.editables) {
      if (!editable.name.startsWith("areas:")) {
        continue;
      }
      // Brick-area rows from older builds may also be double-encoded.
      let content = editable.data as unknown;
      if (typeof content === "string") {
        try {
          content = JSON.parse(content);
        } catch {
          content = null;
        }
      }
      if (content && typeof content === "object" && Array.isArray((content as { bricks?: unknown }).bricks)) {
        stored[editable.name] = content as { bricks: { id: string; type: string; data: Record<string, unknown> }[] };
      } else {
        stored[editable.name] = { bricks: [] };
      }
    }
    setAreaData(stored);
  }, [documentId]);

  useEffect(() => {
    void refreshDocument().catch((err) => setError(messageOf(err)));
  }, [refreshDocument]);

  // AutoSave effect: debounced draft write for pages and snippets.
  useEffect(() => {
    const isPageType = document !== null && (document.type === "page" || document.type === "snippet");
    if (!isPageType) {
      return;
    }
    if (loadedForRef.current !== documentId) {
      // The state writes of the initial load must not trigger a save.
      loadedForRef.current = documentId;
      return;
    }
    const revision = editableRevisionRef.current;
    if (revision <= committedRevisionRef.current) return;
    const payload = JSON.stringify({ editables: buildEditablesPayload() });
    const timer = window.setTimeout(() => {
      if (editorRef.current?.validateEditables(false)) return;
      autoSaveQueueRef.current?.submit({ payload, revision });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [areaData, flatEditables, documentId, document, csrfToken]);

  if (!document) {
    return <div className="document-tab">{error && <p role="alert">{error}</p>}</div>;
  }

  const patchSettings = (patch: Partial<typeof settings>) => {
    settingsRevisionRef.current++;
    setSettings((current) => ({ ...current, ...patch }));
    setDirty(tabKey, true);
  };

  const isPage = document.type === "page" || document.type === "snippet";
  const isEmailTemplate = document.type === "email" && document.template.startsWith("site/emails/");
  const isEditable = isPage || isEmailTemplate;
  const previewURL = `${import.meta.env.VITE_API_BASE_URL ?? ""}/admin/api/v1/documents/${documentId}/preview`;

  const saveDocument = async () => {
    const settingsRevision = settingsRevisionRef.current;
    const editableRevision = editableRevisionRef.current;
    manualWritesRef.current++;
    setDirty(tabKey, true);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (isEditable) {
        const validation = editorRef.current ? editorRef.current.validateEditables(false) : "Dokumenteditor ist nicht verfügbar.";
        if (validation) throw new EditableValidationError(validation);
      }
      const queue = autoSaveQueueRef.current;
      if (!queue) throw new Error("Dokument-Speicherwarteschlange ist nicht verfügbar.");
      await queue.run(async () => {
        if (isEditable) {
          const validation = editorRef.current ? editorRef.current.validateEditables(false) : "Dokumenteditor ist nicht verfügbar.";
          if (validation) throw new EditableValidationError(validation);
        }
        if (document.type !== "folder") {
          const updated = await updateDocumentSettings(csrfToken ?? "", documentId, settings);
          setDocument(updated);
          savedSettingsRevisionRef.current = settingsRevision;
        }
        if (isEditable) {
          const validation = editorRef.current ? editorRef.current.validateEditables(false) : "Dokumenteditor ist nicht verfügbar.";
          if (validation) throw new EditableValidationError(validation);
          const response = await apiFetch(`/documents/${documentId}/save`, {
            method: "POST",
            body: JSON.stringify({ editables: buildEditablesPayload() }),
          }, csrfToken ?? "");
          const result = await response.json() as { version: number };
          committedRevisionRef.current = Math.max(committedRevisionRef.current, editableRevision);
          setNotice(`Gespeichert (Version ${result.version}).`);
        } else {
          const bodyPending = document.type === "email" && emailBodyDirty;
          setNotice(bodyPending
            ? "Einstellungen gespeichert. Der geänderte E-Mail-Body wird erst beim Veröffentlichen übernommen."
            : "Einstellungen gespeichert.");
          if (bodyPending) return;
        }
        if (manualWritesRef.current === 1 && editableRevision === editableRevisionRef.current && settingsRevision === settingsRevisionRef.current) {
          setDirty(tabKey, false);
          if (isEditable || (document.type === "email" && settings.template !== document.template)) {
            setReloadKey((current) => current + 1);
          }
        }
      });
    } catch (err) {
      if (err instanceof EditableValidationError) setEditableValidationError(err.message);
      else setError(messageOf(err));
    } finally {
      manualWritesRef.current--;
      setBusy(false);
    }
  };

  // sendEmail delivers the email document (testTo: Test send to one
  // address instead of the envelope recipients).
  const sendEmail = async (testTo: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiFetch(`/documents/${documentId}/email/send`, {
        method: "POST",
        body: JSON.stringify({ test_to: testTo || undefined }),
      }, csrfToken ?? "");
      const result = await response.json() as { status?: string };
      if (result.status === "sent") {
        setNotice("E-Mail versendet.");
      } else {
        setNotice("Versand fehlgeschlagen (siehe E-Mail-Log).");
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    const settingsRevision = settingsRevisionRef.current;
    const editableRevision = editableRevisionRef.current;
    manualWritesRef.current++;
    setDirty(tabKey, true);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (isEditable) {
        const validation = editorRef.current ? editorRef.current.validateEditables(true) : "Dokumenteditor ist nicht verfügbar.";
        if (validation) throw new EditableValidationError(validation);
      }
      const queue = autoSaveQueueRef.current;
      if (!queue) throw new Error("Dokument-Speicherwarteschlange ist nicht verfügbar.");
      await queue.run(async () => {
        if (isEditable) {
          const validation = editorRef.current ? editorRef.current.validateEditables(true) : "Dokumenteditor ist nicht verfügbar.";
          if (validation) throw new EditableValidationError(validation);
        }
        if (document.type !== "folder") {
          const updated = await updateDocumentSettings(csrfToken ?? "", documentId, settings);
          setDocument(updated);
          savedSettingsRevisionRef.current = settingsRevision;
        }
        if (isEditable) {
          const validation = editorRef.current ? editorRef.current.validateEditables(true) : "Dokumenteditor ist nicht verfügbar.";
          if (validation) throw new EditableValidationError(validation);
        }
        const result = await publishDocument(csrfToken ?? "", documentId, buildEditablesPayload());
        committedRevisionRef.current = Math.max(committedRevisionRef.current, editableRevision);
        setNotice(`Veröffentlicht (Version ${result.version}).`);
        const isCurrent = () => editableRevision === editableRevisionRef.current && settingsRevision === settingsRevisionRef.current;
        if (isCurrent() && manualWritesRef.current === 1) {
          await refreshDocument(isCurrent);
          if (isCurrent() && manualWritesRef.current === 1) {
            setDirty(tabKey, false);
            setEmailBodyDirty(false);
            setReloadKey((current) => current + 1);
          }
        }
        window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
      });
    } catch (err) {
      if (err instanceof EditableValidationError) setEditableValidationError(err.message);
      else setError(messageOf(err));
    } finally {
      manualWritesRef.current--;
      setBusy(false);
    }
  };

  const restoreVersion = async (version: number) => {
    if (settingsRevisionRef.current !== savedSettingsRevisionRef.current) {
      throw new Error("Bitte speichern Sie zuerst die geänderten Dokumenteinstellungen.");
    }
    const editableRevision = editableRevisionRef.current;
    const settingsRevision = settingsRevisionRef.current;
    const queue = autoSaveQueueRef.current;
    if (!queue) throw new Error("Dokument-Speicherwarteschlange ist nicht verfügbar.");
    manualWritesRef.current++;
    setDirty(tabKey, true);
    setBusy(true);
    try {
      await queue.run(async () => {
        const result = await restoreDocumentVersion(csrfToken ?? "", documentId, version);
        committedRevisionRef.current = Math.max(committedRevisionRef.current, editableRevision);
        const isCurrent = () => editableRevision === editableRevisionRef.current && settingsRevision === settingsRevisionRef.current;
        if (isCurrent()) {
          await refreshDocument(isCurrent);
          if (isCurrent()) {
            setNotice(`Version ${result.version} wiederhergestellt – Entwurf aktualisiert.`);
            setDirty(tabKey, false);
            setReloadKey((current) => current + 1);
            return;
          }
        }
        setNotice(`Version ${result.version} wiederhergestellt. Neuere Änderungen bleiben erhalten und können den wiederhergestellten Entwurf überschreiben.`);
      });
    } finally {
      manualWritesRef.current--;
      setBusy(false);
    }
  };

  const panelTabs: { key: DocumentPanel; label: string; icon: string }[] = [
    { key: "edit", label: "Bearbeiten", icon: "edit" },
    ...(isPage ? [{ key: "preview" as const, label: "Vorschau", icon: "visibility" }] : []),
    { key: "eigenschaften", label: "Eigenschaften", icon: "tune" },
    ...(isPage ? [{ key: "versionen" as const, label: "Versionen", icon: "history" }] : []),
    { key: "zeitplan", label: "Zeitplan", icon: "schedule" },
    { key: "abhaengigkeiten", label: "Abhängigkeiten", icon: "account_tree" },
    { key: "notizen", label: "Notizen", icon: "notes" },
    { key: "tags", label: "Tags", icon: "sell" },
    { key: "workflow", label: "Workflow", icon: "checklist" },
  ];

  const settingsSections = document.type === "email"
    ? [{ key: "email", icon: "mail", label: "E-Mail-Einstellungen" }]
    : [
        ...(isPage ? [{ key: "blocks", icon: "add", label: "Bereiche hinzufügen" }] : []),
        { key: "content", icon: "tune", label: "Inhaltseinstellungen" },
        { key: "language", icon: "language", label: "Sprache" },
        { key: "seo", icon: "search", label: "SEO" },
        { key: "navigation", icon: "menu", label: "Navigation" },
      ];
  const selectedSection = settingsSections.some((item) => item.key === settingsSection)
    ? settingsSection
    : settingsSections[0].key;
  const selectedArea = areas.includes(brickArea) ? brickArea : areas[0] ?? "";

  return (
    <div className="document-tab">
      {error && <p role="alert">{error}</p>}
      {editableValidationError && <p role="alert">{editableValidationError}</p>}
      {notice && <p className="ok">{notice}</p>}
      {foreignHolder && <EditLockBanner holder={foreignHolder} onTakeover={takeover} />}
      <SectionSubnav
        items={panelTabs}
        activeKey={activePanel}
        onSelect={setActivePanel}
        ariaLabel="Seitenbereiche"
        controlsId="document-panel-content"
      />

      <div id="document-panel-content" className="document-panel-content" role="tabpanel">
          <div className={`document-edit-layout${settingsOpen ? "" : " document-edit-layout-collapsed"}`} style={activePanel === "edit" ? undefined : { display: "none" }}>
            <div className="document-edit-main">
              {isPage && (
                <IframeLayoutEditor
                  ref={editorRef}
                  areas={areas}
                  areaData={areaData}
                  onChange={changeAreaData}
                  onEditableChange={patchFlatEditable}
                  onInvalidEditable={invalidFlatEditable}
                  previewURL={previewURL}
                  reloadKey={reloadKey}
                  brickTypes={brickTypes}
                />
              )}
              {document.type === "link" && (
                <LinkEditor
                  document={document}
                  settings={settings}
                  onPatch={patchSettings}
                  onSaved={() => setNotice("Link-Ziel gespeichert.")}
                />
              )}
              {document.type === "email" && (
                isEmailTemplate ? (
                  <IframeLayoutEditor
                    ref={editorRef}
                    areas={areas}
                    areaData={areaData}
                    onChange={changeAreaData}
                    onEditableChange={patchFlatEditable}
                    onInvalidEditable={invalidFlatEditable}
                    previewURL={previewURL}
                    reloadKey={reloadKey}
                    brickTypes={brickTypes}
                  />
                ) : <label className="email-body-editor">
                  Mail-Body
                  <textarea
                    rows={12}
                    value={typeof flatEditables.body?.data.text === "string" ? String(flatEditables.body.data.text) : ""}
                    onChange={(event) => {
                      editableRevisionRef.current++;
                      setFlatEditables((current) => ({
                        ...current,
                        body: { name: "body", type: "textarea", data: { text: event.target.value } },
                      }));
                      setEmailBodyDirty(true);
                      setDirty(tabKey, true);
                    }}
                  />
                </label>
              )}
              {document.type === "folder" && (
                <p className="hint">Ordner: Seiten und Links sammeln; die Navigation zeigt ihn als Gruppe mit seinen Kindern.</p>
              )}
              {document.type === "link" && (
                <p className="hint">Interne Link-Ziele folgen Verschiebungen und Umbenennungen über die gespeicherte ID.</p>
              )}
            </div>
            {(isPage || document.type === "link" || document.type === "email") && (
              <div className="document-settings-container">
                <div className="document-settings-rail" aria-label="Dokumenteinstellungen">
                  {settingsSections.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-label={item.label}
                      title={item.label}
                      aria-pressed={settingsOpen && selectedSection === item.key}
                      aria-expanded={settingsOpen && selectedSection === item.key}
                      onClick={() => {
                        setSettingsOpen(!settingsOpen || selectedSection !== item.key);
                        setSettingsSection(item.key);
                      }}
                    >
                      <Icon name={item.icon} />
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label={settingsOpen ? "Dokumenteinstellungen einklappen" : "Dokumenteinstellungen öffnen"}
                    aria-expanded={settingsOpen}
                    title={settingsOpen ? "Dokumenteinstellungen einklappen" : "Dokumenteinstellungen öffnen"}
                    onClick={() => setSettingsOpen((open) => !open)}
                  >
                    <Icon name="tune" />
                  </button>
                </div>
                <aside hidden={!settingsOpen} className="document-settings-sidebar" aria-label="Dokumenteinstellungen">
                  {selectedSection === "blocks" ? (
                    <section className="document-settings-panel">
                      <h3>Bereiche hinzufügen</h3>
                      <p className="hint">Block in einen Bereich ziehen oder per Klick hinzufügen.</p>
                      <label>
                        Zielbereich
                        <select value={selectedArea} onChange={(event) => setBrickArea(event.target.value)}>
                          {areas.map((area) => <option key={area} value={area}>{area}</option>)}
                        </select>
                      </label>
                      {brickInsertError && <p role="alert">{brickInsertError}</p>}
                      {brickTypes.length === 0 && <p className="hint">Keine Blöcke verfügbar.</p>}
                      <div className="document-brick-palette">
                        {brickTypes.map((brick) => (
                          <button
                            key={brick.key}
                            type="button"
                            draggable
                            title={brick.description || brick.label}
                            onDragStart={(event) => {
                              event.dataTransfer.setData("text/tonkago-brick-type", brick.key);
                              event.dataTransfer.effectAllowed = "copy";
                            }}
                            onClick={() => {
                              if (!selectedArea || !editorRef.current?.addBrick(selectedArea, brick.key)) {
                                setBrickInsertError("Der Zielbereich ist in der Vorschau nicht verfügbar.");
                                return;
                              }
                              setBrickInsertError(null);
                            }}
                          >
                            <Icon name="add" />
                            <span>{brick.label || brick.key}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  ) : (
                    <DocumentSettingsSidebar
                      document={document}
                      settings={settings}
                      pageTemplates={pageTemplates}
                      emailTemplates={emailTemplates}
                      onPatch={patchSettings}
                      section={selectedSection}
                    />
                  )}
                </aside>
              </div>
            )}
          </div>
        {activePanel === "preview" && isPage && (
          <div className="document-preview-stage" data-device={previewDevice}>
            <iframe
              key={reloadKey}
              className="document-preview-frame"
              src={`${previewURL}?r=${reloadKey}`}
              title={`Vorschau: ${document.path}`}
            />
          </div>
        )}
        {activePanel === "eigenschaften" && (
          <ElementExtras kind="document" id={documentId} section="eigenschaften" />
        )}
        {activePanel === "versionen" && isPage && (
          <DocumentVersionsPanel
            documentId={documentId}
            onRestore={restoreVersion}
            documentBusy={busy}
          />
        )}
        {activePanel === "zeitplan" && (
          <ElementExtras kind="document" id={documentId} section="zeitplan" />
        )}
        {activePanel === "abhaengigkeiten" && (
          <ElementExtras kind="document" id={documentId} section="abhaengigkeiten" />
        )}
        {activePanel === "notizen" && (
          <ElementExtras kind="document" id={documentId} section="notizen" />
        )}
        {activePanel === "tags" && (
          <ElementExtras kind="document" id={documentId} section="tags" />
        )}
        {activePanel === "workflow" && <WorkflowStatus kind="document" id={documentId} />}
      </div>
      {activePanel === "preview" && isPage && (
        <div className="document-preview-toolbar" role="group" aria-label="Vorschaugröße">
          {PREVIEW_DEVICES.map((device) => (
            <button
              key={device.key}
              type="button"
              aria-pressed={previewDevice === device.key}
              title={device.title}
              className={previewDevice === device.key ? "document-preview-size-active" : ""}
              onClick={() => setPreviewDevice(device.key)}
            >
              {device.label}
            </button>
          ))}
        </div>
      )}
      <ActionFooter label="Dokumentaktionen" info={<>
          <strong title={document.path}>{document.path}</strong>
          <span>{document.type}</span>
          {document.published && <span className="document-published">Veröffentlicht</span>}
          {isDirty && <span>Ungespeicherte Änderungen</span>}
        </>}>
          {document.type !== "folder" && (
            <button type="button" disabled={busy} onClick={() => void saveDocument()}>
              <Icon name="save" /> {isEditable ? "Entwurf speichern" : "Speichern"}
            </button>
          )}
          {document.type === "email" && (
            <>
              <button
                type="button"
                disabled={busy}
                title="Versendet an eine Test-Adresse statt der Empfänger"
                onClick={() => {
                  const testTo = window.prompt("Test-Empfänger (E-Mail):", "test@example.com");
                  if (!testTo) {
                    return;
                  }
                  void sendEmail(testTo);
                }}
              >
                <Icon name="send" /> Test senden
              </button>
              <button type="button" disabled={busy} onClick={() => {
                void uiConfirm(`E-Mail an die Empfänger des Dokuments versenden? (${settings.email_to})`, { title: "E-Mail senden", confirmLabel: "Senden" }).then((confirmed) => {
                  if (confirmed) {
                    void sendEmail("");
                  }
                });
              }}>
                <Icon name="send" /> Senden
              </button>
            </>
          )}
          <button type="button" className="primary" disabled={busy} onClick={() => void publish()}>
            <Icon name="publish" /> Veröffentlichen
          </button>
      </ActionFooter>
    </div>
  );
}

function DocumentSettingsSidebar({
  document,
  settings,
  pageTemplates,
  emailTemplates,
  onPatch,
  section,
}: {
  document: Document;
  settings: DocumentSettings;
  pageTemplates: { name: string; label: string }[];
  emailTemplates: { name: string; label: string }[];
  onPatch: (patch: Partial<DocumentSettings>) => void;
  section: string;
}) {
  return (
    <>
      {document.type === "email" ? (
        <section className="document-settings-panel">
          <h3>E-Mail-Einstellungen</h3>
          <label>
            E-Mail-Template
            <select value={settings.template.startsWith("site/emails/") ? settings.template : ""} onChange={(event) => onPatch({ template: event.target.value })}>
              <option value="">Bisheriger E-Mail-Body</option>
              {settings.template.startsWith("site/emails/") && !emailTemplates.some((template) => template.name === settings.template) && (
                <option value={settings.template}>{settings.template}</option>
              )}
              {emailTemplates.map((template) => <option key={template.name} value={template.name}>{template.label}</option>)}
            </select>
          </label>
          <p className="hint">Template-Wechsel mit „Speichern“ übernehmen.</p>
          {settings.template.startsWith("site/emails/") && (
            <p className="hint">E-Mail-Links und Bilder benötigen aktuell absolute URLs. Relative interne Ziele blockieren den Versand.</p>
          )}
          <label>
            Betreff
            <input value={settings.email_subject} onChange={(event) => onPatch({ email_subject: event.target.value })} />
          </label>
          <label>
            Von
            <input value={settings.email_from} onChange={(event) => onPatch({ email_from: event.target.value })} />
          </label>
          <label>
            An
            <input value={settings.email_to} onChange={(event) => onPatch({ email_to: event.target.value })} />
          </label>
          <label>
            Reply-To
            <input value={settings.email_reply_to} onChange={(event) => onPatch({ email_reply_to: event.target.value })} />
          </label>
          <p className="hint">Der Body wird beim Veröffentlichen übernommen; E-Mail-Dokumente sind nicht öffentlich.</p>
        </section>
      ) : (
        <>
          <section className="document-settings-panel" hidden={section !== "content"}>
            <h3>Inhaltseinstellungen</h3>
            <label>
              Template
              <select value={settings.template} onChange={(event) => onPatch({ template: event.target.value })}>
                {pageTemplates.some((template) => template.name === settings.template) ? null : (
                  <option value={settings.template}>{settings.template || "—"}</option>
                )}
                {pageTemplates.map((template) => (
                  <option key={template.name} value={template.name}>{template.label}</option>
                ))}
              </select>
            </label>
          </section>
          <section className="document-settings-panel" hidden={section !== "language"}>
            <h3>Sprache</h3>
            <label>
              Sprache
              <input value={settings.language} onChange={(event) => onPatch({ language: event.target.value })} />
            </label>
            {document.type === "page" || document.type === "snippet" ? (
              <DocumentTranslationsPanel documentId={document.id} />
            ) : null}
          </section>
          <section className="document-settings-panel" hidden={section !== "seo"}>
            <h3>SEO</h3>
            <label>
              SEO-Titel
              <input value={settings.seo_title} onChange={(event) => onPatch({ seo_title: event.target.value })} />
            </label>
            <label>
              SEO-Beschreibung
              <textarea value={settings.seo_description} onChange={(event) => onPatch({ seo_description: event.target.value })} rows={3} />
            </label>
            <label>
              Canonical
              <input value={settings.seo_canonical} onChange={(event) => onPatch({ seo_canonical: event.target.value })} />
            </label>
            <label>
              Robots
              <input value={settings.seo_robots} onChange={(event) => onPatch({ seo_robots: event.target.value })} />
            </label>
          </section>
          <section className="document-settings-panel" hidden={section !== "navigation"}>
            <h3>Navigation</h3>
            <label>
              Navigationsname
              <input value={settings.nav_name} onChange={(event) => onPatch({ nav_name: event.target.value })} />
            </label>
            <label>
              Navigationstitel
              <input value={settings.nav_title} onChange={(event) => onPatch({ nav_title: event.target.value })} />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={settings.nav_hidden}
                onChange={(event) => onPatch({ nav_hidden: event.target.checked })}
              />
              In Navigation verstecken
            </label>
          </section>
        </>
      )}
    </>
  );
}

// LinkEditor is the editor-style link editor: choose URL, E-Mail,
// Seite or Asset as target. Internal targets are set by dragging a
// document or asset in; only the ID is stored, the display shows the
// current path so moves and renames keep the link working.
function LinkEditor({ document, settings, onPatch, onSaved }: {
  document: Document;
  settings: DocumentSettings;
  onPatch: (patch: Partial<DocumentSettings>) => void;
  onSaved: () => void;
}) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [mode, setMode] = useState<LinkMode>(() =>
    settings.link_document_id !== null ? "document"
      : settings.link_asset_id !== null ? "asset"
      : settings.link_target.toLowerCase().startsWith("mailto:") ? "mailto"
      : "url",
  );
  const [targetPath, setTargetPath] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectorOpen, setSelectorOpen] = useState(false);

  // Resolve the display name of the internal target (path of the
  // document or filename of the asset).
  useEffect(() => {
    if (mode === "document" && settings.link_document_id !== null) {
      void getDocument(settings.link_document_id)
        .then((row) => setTargetPath(row.path))
        .catch(() => setTargetPath(`Dokument #${settings.link_document_id}`));
    } else if (mode === "asset" && settings.link_asset_id !== null) {
      void getAsset(settings.link_asset_id)
        .then((row: Asset) => setTargetPath(row.path || row.filename))
        .catch(() => setTargetPath(`Asset #${settings.link_asset_id}`));
    } else {
      setTargetPath("");
    }
  }, [mode, settings.link_document_id, settings.link_asset_id]);

  const switchMode = (next: LinkMode) => {
    setMode(next);
    onPatch({ link_document_id: null, link_asset_id: null, link_target: "" });
  };

  const url = mode === "mailto" ? settings.link_target.replace(/^mailto:/i, "") : settings.link_target;
  const setURL = (value: string) => {
    onPatch({ link_target: mode === "mailto" && value.trim() !== "" ? `mailto:${value.trim()}` : value });
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await updateDocumentSettings(csrfToken ?? "", document.id, settings);
      onSaved();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const documentID = Number(event.dataTransfer.getData("text/tonkago-document"));
    const assetID = Number(event.dataTransfer.getData("text/tonkago-asset"));
    if (documentID) {
      setMode("document");
      onPatch({ link_document_id: documentID, link_asset_id: null, link_target: "" });
    } else if (assetID) {
      setMode("asset");
      onPatch({ link_asset_id: assetID, link_document_id: null, link_target: "" });
    }
  };

  return (
    <div className="link-editor">
      <h3><Icon name="link" /> Link-Ziel</h3>
      <div className="class-groups">
        {([
          ["url", "public", "URL"],
          ["mailto", "mail", "E-Mail"],
          ["document", "description", "Seite"],
          ["asset", "image", "Asset"],
        ] as const).map(([option, icon, label]) => (
          <button
            key={option}
            type="button"
            className={`class-option ${mode === option ? "class-option-selected" : ""}`}
            onClick={() => switchMode(option)}
          >
            <Icon name={icon} /> {label}
          </button>
        ))}
      </div>
      {(mode === "url" || mode === "mailto") && (
        <label className="field">
          <span>{mode === "url" ? "URL (http/https)" : "E-Mail-Adresse"}</span>
          <input
            value={url}
            placeholder={mode === "url" ? "https://example.com" : "name@example.com"}
            onChange={(event) => setURL(event.target.value)}
          />
        </label>
      )}
      {(mode === "document" || mode === "asset") && (
        <div
          className="link-dropzone"
          onDragOver={(event) => event.preventDefault()}
          onDrop={onDrop}
        >
          {targetPath ? (
            <span>
              <Icon name={mode === "document" ? "description" : "image"} />{" "}
              <code>{targetPath}</code>
              <small> — verknüpft über ID #{mode === "document" ? settings.link_document_id : settings.link_asset_id}</small>
            </span>
          ) : (
            <span className="hint">Seite/Asset hier hineinziehen oder auswählen — gespeichert wird die ID, angezeigt der Pfad.</span>
          )}
          <button type="button" onClick={() => setSelectorOpen(true)}>
            {mode === "document" ? "Seite wählen" : "Asset wählen"}
          </button>
        </div>
      )}
      <ElementSelector
        open={selectorOpen}
        kinds={mode === "document" ? ["document"] : ["asset"]}
        title={mode === "document" ? "Link-Ziel Seite wählen" : "Link-Ziel Asset wählen"}
        onClose={() => setSelectorOpen(false)}
        onPick={(kind, id) => {
          if (kind === "document") {
            setMode("document");
            onPatch({ link_document_id: id, link_asset_id: null, link_target: "" });
          } else {
            setMode("asset");
            onPatch({ link_asset_id: id, link_document_id: null, link_target: "" });
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
          Link speichern
        </button>
      </div>
    </div>
  );
}

// DocumentTranslationsPanel manages the language linking (editor-style
// translations): group members per language, link via the element
// selector, unlink per member.
function DocumentTranslationsPanel({ documentId }: { documentId: number }) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [members, setMembers] = useState<Document[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [show, setShow] = useState(false);

  const load = () => {
    void listDocumentTranslations(documentId)
      .then(setMembers)
      .catch((err) => setError(messageOf(err)));
  };

  useEffect(() => {
    if (show) {
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, documentId]);

  const link = async (targetId: number) => {
    setError(null);
    try {
      await linkDocumentTranslation(csrfToken ?? "", documentId, targetId);
      setSelectorOpen(false);
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const unlink = async (targetId: number) => {
    setError(null);
    try {
      await unlinkDocumentTranslation(csrfToken ?? "", documentId, targetId);
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  if (!show) {
    return (
      <button type="button" onClick={() => setShow(true)}>
        Übersetzungen anzeigen
      </button>
    );
  }

  return (
    <div className="document-translations">
      <h3>Übersetzungen</h3>
      {error && <p role="alert">{error}</p>}
      <table className="versions-table">
        <thead>
          <tr>
            <th>Sprache</th>
            <th>Pfad</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.id}>
              <td>{member.language || "—"}</td>
              <td>{member.path}</td>
              <td>
                {member.id !== documentId ? (
                  <button type="button" onClick={() => void unlink(member.id)}>
                    Verknüpfung aufheben
                  </button>
                ) : (
                  <span className="hint">dieses Dokument</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="actions">
        <button type="button" onClick={() => setSelectorOpen(true)}>
          Seite verknüpfen …
        </button>
        <button type="button" onClick={() => setShow(false)}>
          Ausblenden
        </button>
      </div>
      <ElementSelector
        open={selectorOpen}
        kinds={["document"]}
        title="Übersetzung verknüpfen"
        onClose={() => setSelectorOpen(false)}
        onPick={(_kind, id) => void link(id)}
      />
    </div>
  );
}

// DocumentVersionsPanel lists the version history (editor-style
// versions tab): newest first, restore loads a version into the working
// draft (the preview shows it; publishing makes it live).
function DocumentVersionsPanel({
  documentId,
  onRestore,
  documentBusy,
}: {
  documentId: number;
  onRestore: (version: number) => Promise<void>;
  documentBusy: boolean;
}) {
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void listDocumentVersions(documentId)
      .then(setVersions)
      .catch((err) => setError(messageOf(err)));
  }, [documentId]);

  const restore = async (version: DocumentVersion) => {
    if (!(await uiConfirm(`Version ${version.number} (${version.kind}) als Arbeitsentwurf wiederherstellen?`, { title: "Wiederherstellen", confirmLabel: "Wiederherstellen" }))) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onRestore(version.number);
      const history = await listDocumentVersions(documentId);
      setVersions(history);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const kindLabel = (kind: string) =>
    kind === "publish" ? "Veröffentlichung" : kind === "unpublish" ? "Depubliziert" : "Entwurf";

  return (
    <div className="document-versions">
      <h3>Versionshistorie</h3>
      {error && <p role="alert">{error}</p>}
      <table className="versions-table">
        <thead>
          <tr>
            <th>Version</th>
            <th>Art</th>
            <th>Erstellt</th>
            <th>Notiz</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {versions.map((version) => (
            <tr key={version.number}>
              <td>
                {version.number}
                {version.restored_from !== null && (
                  <span className="tree-hint" title={`Wiederhergestellt aus Version ${version.restored_from}`}>
                    <Icon name="undo" aria-hidden />{version.restored_from}
                  </span>
                )}
              </td>
              <td>{kindLabel(version.kind)}</td>
              <td>{new Date(version.created_at).toLocaleString("de-DE")}</td>
              <td>{version.note ?? ""}</td>
              <td>
                <button type="button" disabled={busy || documentBusy} onClick={() => void restore(version)}>
                  Wiederherstellen
                </button>
              </td>
            </tr>
          ))}
          {versions.length === 0 && (
            <tr>
              <td colSpan={5}>Noch keine Versionen gespeichert.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
