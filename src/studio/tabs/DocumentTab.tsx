// Document tab of the TonkaGo-Studio: settings (SEO, Navigation, Template,
// Sprache) auf der linken Seite einblendbar, Publish der Editables,
// Versions-Historie.
import { useEffect, useRef, useState } from "react";

import { apiFetch } from "../../api/client";
import { getAsset, type Asset } from "../../api/assets";
import {
  convertDocument,
  getDocument,
  listDocumentTranslations,
  listDocumentVersions,
  linkDocumentTranslation,
  publishDocument,
  restoreDocumentVersion,
  unlinkDocumentTranslation,
  updateDocumentSettings,
  type Document,
  type DocumentVersion,
} from "../../api/documents";
import { IframeLayoutEditor, type BrickTypeView } from "./IframeLayoutEditor";
import { useAuthStore } from "../auth/authStore";
import { useTabsStore } from "../workspace/tabsStore";
import { messageOf } from "./messages";
import { Icon } from "../ui/Icon";
import { ElementExtras } from "../ElementExtras";
import { ElementSelector } from "../ui/ElementSelector";
import { useEditLock } from "../useEditLock";
import { EditLockBanner } from "../EditLockBanner";
import { WorkflowStatus } from "./WorkflowStatus";

// Link target modes of a link document (ReferenceCMS-style): external URL,
// mailto: address or an internal reference to a document/asset by ID —
// internal targets resolve at read time so moves keep URLs alive.
type LinkMode = "url" | "mailto" | "document" | "asset";

interface Props {
  documentId: number;
}

const DEFAULT_TEMPLATE = "site/pages/default.html";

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
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const setDirty = useTabsStore((state) => state.setDirty);
  const { foreignHolder, takeover } = useEditLock("document", documentId);

  const [document, setDocument] = useState<Document | null>(null);
  const [showSettings, setShowSettings] = useState(true);
  const [settings, setSettings] = useState<DocumentSettings>(emptySettings());
  // Flat editables placed by the page template ({{ .Doc.Input ... }}):
  // name → row with type and data; the iframe editor patches them.
  const [flatEditables, setFlatEditables] = useState<Record<string, { name: string; type: string; data: Record<string, unknown> }>>({});
  const [areas, setAreas] = useState<string[]>(["content"]);
  const [brickTypes, setBrickTypes] = useState<BrickTypeView[]>([]);
  const [pageTemplates, setPageTemplates] = useState<{ name: string; label: string }[]>([]);

  // Selectable page templates come from the active theme (ReferenceCMS
  // style); the current value stays selectable even when the theme
  // no longer provides it.
  useEffect(() => {
    apiFetch("/document-templates")
      .then((response) => response.json())
      .then((body: { name: string; label: string }[]) => setPageTemplates(body ?? []))
      .catch(() => setPageTemplates([]));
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
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [showVersions, setShowVersions] = useState(false);
  // AutoSave (ReferenceCMS-style): edit changes reach the server draft after
  // a short debounce; identical content is skipped server-side by the
  // version content hash. The first payload write after loading is
  // suppressed so a fresh open never creates a no-op save.
  const loadedForRef = useRef<number>(0);
  const autoSaveBusyRef = useRef(false);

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
    return editables;
  };

  // patchFlatEditable merges one field change from the iframe editor.
  const patchFlatEditable = (name: string, type: string, patch: Record<string, unknown>) => {
    setFlatEditables((current) => {
      const existing = current[name];
      const row = existing ?? { name, type, data: {} };
      return { ...current, [name]: { ...row, type, data: { ...row.data, ...patch } } };
    });
    setDirty(activeKey, true);
  };

  // changeAreaData receives the next brick areas from the layout editor
  // (structural operations and inline field inputs) and marks the tab
  // dirty.
  const changeAreaData = (next: Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }>) => {
    setAreaData(next);
    setDirty(activeKey, true);
  };

  useEffect(() => {
    void getDocument(documentId)
      .then((loaded) => {
        setDocument(loaded);
        setSettings({
          ...emptySettings(loaded.template || DEFAULT_TEMPLATE),
          language: loaded.language || "de",
          seo_title: loaded.seo_title || "",
          nav_name: loaded.nav_name || "",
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
          // Unwrap doubly-encoded rows from older builds.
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
        // Load the areas of the template and any stored brick areas.
        void fetch(`/admin/api/v1/documents/areas?template=${encodeURIComponent(loaded.template || "")}`, {
          credentials: "include",
        })
          .then((response) => response.json())
          .then((body) => setAreas(body.areas ?? ["content"]))
          .catch(() => setAreas(["content"]));
        const stored: Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }> = {};
        for (const editable of loaded.editables) {
          if (!editable.name.startsWith("areas:")) {
            continue;
          }
          // Rows stored by older builds carry the brick list as a
          // doubly-encoded JSON string; unwrap it before use.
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
        if (loaded.editables.length > 0) {
          setShowSettings(false);
        }
      })
      .catch((err) => setError(messageOf(err)));
  }, [documentId]);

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
    const timer = window.setTimeout(() => {
      if (autoSaveBusyRef.current) {
        return;
      }
      autoSaveBusyRef.current = true;
      void apiFetch(`/documents/${documentId}/save`, {
        method: "POST",
        body: JSON.stringify({ editables: buildEditablesPayload() }),
      }, csrfToken ?? "")
        .then(() => setDirty(activeKey, false))
        .catch(() => {
          // Keep the tab dirty; the manual save button still works.
        })
        .finally(() => {
          autoSaveBusyRef.current = false;
        });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [areaData, flatEditables, documentId, document, activeKey, csrfToken, setDirty]);

  if (!document) {
    return <div className="document-tab">{error && <p role="alert">{error}</p>}</div>;
  }

  const patchSettings = (patch: Partial<typeof settings>) => {
    setSettings((current) => ({ ...current, ...patch }));
    setDirty(activeKey, true);
  };

  const saveSettings = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateDocumentSettings(csrfToken ?? "", documentId, settings);
      setDocument(updated);
      setNotice("Einstellungen gespeichert.");
      setDirty(activeKey, false);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const isPage = document.type === "page" || document.type === "snippet";

  return (
    <div className="document-tab">
      <h2>{document.path}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      {foreignHolder && <EditLockBanner holder={foreignHolder} onTakeover={takeover} />}
      {document.published && <p className="ok">veröffentlicht</p>}
      {(() => {
        const base = import.meta.env.VITE_API_BASE_URL as string | undefined;
        const previewURL = `${base ?? ""}/admin/api/v1/documents/${documentId}/preview`;
        return (
          <>
            <div className="actions">
              {isPage && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const editables = buildEditablesPayload();
                  setBusy(true);
                  setError(null);
                  apiFetch(`/documents/${documentId}/save`, {
                    method: "POST",
                    body: JSON.stringify({ editables }),
                  }, csrfToken ?? "")
                    .then((response) => response.json() as Promise<{ version: number }>)
                    .then((result) => {
                      setNotice(`Layout gespeichert (Version ${result.version}).`);
                      setDirty(activeKey, false);
                      setReloadKey((current) => current + 1);
                    })
                    .catch((err) => setError(messageOf(err)))
                    .finally(() => setBusy(false));
                }}
              >
                💾 Layout speichern
              </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const editables = buildEditablesPayload();
                  setBusy(true);
                  setError(null);
                  setNotice(null);
                  publishDocument(csrfToken ?? "", documentId, editables)
                    .then((result) => {
                      setNotice(`Veröffentlicht (Version ${result.version}).`);
                      setDirty(activeKey, false);
                      setReloadKey((current) => current + 1);
                      window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
                    })
                    .catch((err) => setError(messageOf(err)))
                    .finally(() => setBusy(false));
                }}
              >
                Veröffentlichen
              </button>
              <a
                className="preview-link"
                href={previewURL}
                target="_blank"
                rel="noreferrer"
              >
                🖥 Vorschau in neuem Tab
              </a>
              {isPage && (
                <button type="button" onClick={() => setShowVersions(!showVersions)}>
                  {showVersions ? "Versionen ausblenden" : "Versionen anzeigen"}
                </button>
              )}
              {!document.published && document.type !== "folder" && (
                <ConvertControl
                  documentId={documentId}
                  currentType={document.type}
                  onConverted={(converted) => {
                    setDocument(converted);
                    setNotice(`Dokument umgebaut zu ${converted.type}.`);
                    setDirty(activeKey, false);
                    setReloadKey((current) => current + 1);
                    window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
                  }}
                  onError={setError}
                />
              )}
            </div>
            {showVersions && isPage && (
              <DocumentVersionsPanel
                documentId={documentId}
                onRestored={(version) => {
                  setNotice(`Version ${version} wiederhergestellt – Entwurf aktualisiert.`);
                  setReloadKey((current) => current + 1);
                  void getDocument(documentId).then((loaded) => setDocument(loaded));
                }}
              />
            )}
            {(document.type === "page" || document.type === "snippet") && (
              <DocumentTranslationsPanel documentId={documentId} />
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
              <label className="email-body-editor">
                Mail-Body
                <textarea
                  rows={12}
                  value={
                    typeof flatEditables["body"]?.data.text === "string"
                      ? String(flatEditables["body"].data.text)
                      : ""
                  }
                  onChange={(event) => {
                    const next = { ...flatEditables };
                    next["body"] = { name: "body", type: "textarea", data: { text: event.target.value } };
                    setFlatEditables(next);
                    setDirty(activeKey, true);
                  }}
                />
              </label>
            )}
            {isPage && (
              <IframeLayoutEditor
                areas={areas}
                areaData={areaData}
                onChange={changeAreaData}
                onEditableChange={patchFlatEditable}
                previewURL={previewURL}
                reloadKey={reloadKey}
                brickTypes={brickTypes}
              />
            )}
          </>
        );
      })()}

      <ElementExtras kind="document" id={documentId} />

      <WorkflowStatus kind="document" id={documentId} />

      {(isPage || document.type === "email") && (
        <button type="button" className="settings-toggle" onClick={() => setShowSettings(!showSettings)}>
          <Icon name="settings" /> {showSettings ? "Einstellungen ausblenden" : "Einstellungen einblenden"}
        </button>
      )}

      {(isPage || document.type === "link" || document.type === "email") && (
        <div className="document-layout">
          {showSettings && (
            <div className="document-settings">
              <h3>Einstellungen</h3>
              {document.type === "email" ? (
                <>
                  <label>
                    Betreff
                    <input
                      value={settings.email_subject}
                      onChange={(event) => patchSettings({ email_subject: event.target.value })}
                    />
                  </label>
                  <label>
                    Von
                    <input value={settings.email_from} onChange={(event) => patchSettings({ email_from: event.target.value })} />
                  </label>
                  <label>
                    An
                    <input value={settings.email_to} onChange={(event) => patchSettings({ email_to: event.target.value })} />
                  </label>
                  <label>
                    Reply-To
                    <input
                      value={settings.email_reply_to}
                      onChange={(event) => patchSettings({ email_reply_to: event.target.value })}
                    />
                  </label>
                  <p className="hint">Der Inhalt unten (Editables) ist der Mail-Body; E-Mails erscheinen nicht öffentlich.</p>
                </>
              ) : (
                <>
                  <label>
                    Template
                    <select value={settings.template} onChange={(event) => patchSettings({ template: event.target.value })}>
                      {pageTemplates.some((template) => template.name === settings.template) ? null : (
                        <option value={settings.template}>{settings.template || "—"}</option>
                      )}
                      {pageTemplates.map((template) => (
                        <option key={template.name} value={template.name}>
                          {template.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Sprache
                    <input value={settings.language} onChange={(event) => patchSettings({ language: event.target.value })} />
                  </label>
                  <label>
                    SEO-Titel
                    <input value={settings.seo_title} onChange={(event) => patchSettings({ seo_title: event.target.value })} />
                  </label>
                  <label>
                    SEO-Beschreibung
                    <input
                      value={settings.seo_description}
                      onChange={(event) => patchSettings({ seo_description: event.target.value })}
                    />
                  </label>
                  <label>
                    Canonical
                    <input
                      value={settings.seo_canonical}
                      onChange={(event) => patchSettings({ seo_canonical: event.target.value })}
                    />
                  </label>
                  <label>
                    Robots
                    <input value={settings.seo_robots} onChange={(event) => patchSettings({ seo_robots: event.target.value })} />
                  </label>
                  <label>
                    Navigationsname
                    <input value={settings.nav_name} onChange={(event) => patchSettings({ nav_name: event.target.value })} />
                  </label>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={settings.nav_hidden}
                      onChange={(event) => patchSettings({ nav_hidden: event.target.checked })}
                    />
                    In Navigation verstecken
                  </label>
                  {document.type === "link" && (
                    <p className="hint">Link-Ziel wird im Link-Editor oben gepflegt.</p>
                  )}
                </>
              )}
              <div className="actions">
                <button type="button" disabled={busy} onClick={() => void saveSettings()}>
                  Einstellungen speichern
                </button>
      {document.type === "email" && (
        <p className="hint">E-Mail-Dokument: Betreff/Adressen oben, Body als Editables; der Versand läuft über den Mailversand des Projekts.</p>
      )}
    </div>
            </div>
          )}
        </div>
      )}

      {document.type === "folder" && (
        <p className="hint">Ordner: Gliedereinander-Seiten und Links sammeln; die Navigation zeigt ihn als Gruppe mit seinen Kindern.</p>
      )}
      {document.type === "link" && (
        <p className="hint">Link-Dokument: Die öffentliche URL leitet zum Ziel weiter; interne Ziele (Seite/Asset) folgen Verschiebungen über die gespeicherte ID.</p>
      )}
    </div>
  );
}

// LinkEditor is the ReferenceCMS-style link editor: choose URL, E-Mail,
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

// ConvertControl changes the document type (ReferenceCMS-style convert):
// refused server-side for folders, roots, locked and published docs.
function ConvertControl({
  documentId,
  currentType,
  onConverted,
  onError,
}: {
  documentId: number;
  currentType: string;
  onConverted: (document: Document) => void;
  onError: (message: string) => void;
}) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [target, setTarget] = useState("");

  const convert = async () => {
    if (!target) {
      return;
    }
    if (!window.confirm(`Dokument wirklich zu „${target}“ umbauen? Der Typ wird in der Historie vermerkt.`)) {
      return;
    }
    try {
      const converted = await convertDocument(csrfToken ?? "", documentId, target);
      setTarget("");
      onConverted(converted);
    } catch (err) {
      onError(messageOf(err));
    }
  };

  const options = (["page", "snippet", "email", "link"] as const).filter((type) => type !== currentType);

  return (
    <span className="convert-control">
      <select value={target} onChange={(event) => setTarget(event.target.value)} aria-label="Umbauen zu">
        <option value="">Umbauen zu …</option>
        {options.map((type) => (
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </select>
      <button type="button" disabled={!target} onClick={() => void convert()}>
        Umbauen
      </button>
    </span>
  );
}

// DocumentTranslationsPanel manages the language linking (ReferenceCMS-style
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

// DocumentVersionsPanel lists the version history (ReferenceCMS-style
// versions tab): newest first, restore loads a version into the working
// draft (the preview shows it; publishing makes it live).
function DocumentVersionsPanel({
  documentId,
  onRestored,
}: {
  documentId: number;
  onRestored: (version: number) => void;
}) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void listDocumentVersions(documentId)
      .then(setVersions)
      .catch((err) => setError(messageOf(err)));
  }, [documentId]);

  const restore = async (version: DocumentVersion) => {
    if (!window.confirm(`Version ${version.number} (${version.kind}) als Arbeitsentwurf wiederherstellen?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await restoreDocumentVersion(csrfToken ?? "", documentId, version.number);
      onRestored(result.version);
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
                    ↩{version.restored_from}
                  </span>
                )}
              </td>
              <td>{kindLabel(version.kind)}</td>
              <td>{new Date(version.created_at).toLocaleString("de-DE")}</td>
              <td>{version.note ?? ""}</td>
              <td>
                <button type="button" disabled={busy} onClick={() => void restore(version)}>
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
