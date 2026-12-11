// Document tab of the TonkaGo-Studio with section navigation, inline
// preview, editable layout, and collapsible document settings.
import { useT } from "../../i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import { getAsset, type Asset } from "../../../api/assets";
import {
  createDocumentTranslation,
  discardDocumentDraft,
  getDocument,
  getDocumentDraft,
  listDocumentAreas,
  listDocumentTranslations,
  linkDocumentTranslation,
  publishDocument,
  restoreDocumentVersion,
  unlinkDocumentTranslation,
  updateDocumentSettings,
  type Document,
} from "../../../api/documents";
import { listLanguages, type Language } from "../../../api/languages";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { IframeLayoutEditor, type BrickTypeView, type IframeLayoutEditorHandle } from "./IframeLayoutEditor";
import { DocumentVersionsPanel } from "./DocumentVersionsPanel";
import { useAuthStore } from "../../auth/authStore";
import { useTabsStore } from "../../workspace/tabsStore";
import { useOpenTab } from "../../workspace/tabRoutes";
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
import { Modal } from "../../ui/Modal";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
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
const previewDevices = (t: (text: string) => string): { key: PreviewDevice; label: string; title: string }[] => [
  { key: "mobile-landscape", label: t("documents.device_mobile_landscape"), title: t("documents.device_mobile_landscape_title") },
  { key: "mobile-portrait", label: t("documents.device_mobile_portrait"), title: t("documents.device_mobile_portrait_title") },
  { key: "tablet", label: t("documents.device_tablet"), title: t("documents.device_tablet_title") },
  { key: "desktop", label: t("documents.device_desktop"), title: t("documents.device_desktop_title") },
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

// PreviewFrame toggles the ReferenceCMS-style editable outline inside the
// same-origin preview iframe (dashed outline + name label per
// marker); the eye itself lives in the settings rail above.
function PreviewFrame({ src, title, editablesVisible }: { src: string; title: string; editablesVisible: boolean }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const apply = useCallback(() => {
    try {
      const doc = frameRef.current?.contentDocument;
      if (!doc) return;
      doc.documentElement.classList.toggle("tonkago-editables-visible", editablesVisible);
      let style = doc.getElementById("tonkago-preview-editables-style") as HTMLStyleElement | null;
      if (!style) {
        style = doc.createElement("style");
        style.id = "tonkago-preview-editables-style";
        style.textContent = `
          html.tonkago-editables-visible [data-tonkago-editable] {
            outline: 2px dashed #c2185b !important; outline-offset: 2px;
          }
          html.tonkago-editables-visible [data-tonkago-editable]::after {
            content: attr(data-tonkago-editable);
            position: absolute; left: 0; top: -1.15em;
            padding: 1px 5px; border-radius: 3px;
            background: #c2185b; color: #fff;
            font: 10px/1.4 system-ui, sans-serif; white-space: nowrap;
          }
        `;
        doc.head.appendChild(style);
      }
      doc.querySelectorAll<HTMLElement>("[data-tonkago-editable]").forEach((marker) => {
        if (getComputedStyle(marker).position === "static") {
          marker.style.position = "relative";
        }
      });
    } catch {
      // Cross-origin or not loaded yet: the onLoad handler reapplies.
    }
  }, [editablesVisible]);
  useEffect(apply, [apply, src]);
  return (
    <iframe
      ref={frameRef}
      className="document-preview-frame"
      src={src}
      title={title}
      onLoad={apply}
    />
  );
}

export function DocumentTab({ documentId }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const studioLanguage = useAuthStore((state) => state.user?.language);
  const tabKey = `document:${documentId}`;
  const setDirty = useTabsStore((state) => state.setDirty);
  const openTab = useOpenTab();
  const isDirty = useTabsStore((state) => state.tabs.some((tab) => tab.key === tabKey && tab.dirty));
  const { foreignHolder, takeover } = useEditLock("document", documentId);
  // Success feedback goes through the global toast stack instead of
  // an inline banner, so saving never shifts the editor layout down.
  const pushToast = useToastStore((state) => state.push);
  const notifySuccess = useCallback((message: string) => pushToast(message, "success"), [pushToast]);
  const [document, setDocument] = useState<Document | null>(null);
  const [activePanel, setActivePanel] = useState<DocumentPanel>("edit");
  // Toast anchor: while this document editor is visible, the global
  // ToastStack portals into the edit area (lower corner above the
  // footer, beside the collapsible settings sidebar) instead of
  // covering the action buttons at the window edge.
  const toastHostRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const host =
      activePanel === "edit"
        ? toastHostRef.current
        : globalThis.document.querySelector<HTMLElement>("[data-studio-toast-host]");
    if (!host) return;
    host.dataset.studioToastActive = "true";
    return () => {
      delete host.dataset.studioToastActive;
    };
  }, [activePanel, document]);
  // Deep-link from the tree ("Verknüpfungen anzeigen"): open the tab
  // directly on the requested panel, then clear it so a later manual
  // switch does not fight the stored value.
  const requestedPanel = useTabsStore((state) => state.tabs.find((tab) => tab.key === tabKey)?.panel);
  const setPanel = useTabsStore((state) => state.setPanel);
  useEffect(() => {
    if (!requestedPanel) return;
    setActivePanel(requestedPanel as DocumentPanel);
    setPanel(tabKey, undefined);
  }, [requestedPanel, setPanel, tabKey]);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [settingsSection, setSettingsSection] = useState("content");
  const [brickArea, setBrickArea] = useState("");
  const [brickInsertError, setBrickInsertError] = useState<string | null>(null);
  const editorRef = useRef<IframeLayoutEditorHandle>(null);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>("desktop");
  // Eye toggle (ReferenceCMS-style): outline every editable on the page.
  const [editablesVisible, setEditablesVisible] = useState(false);
  // ID jumper (ReferenceCMS-style): the header ID field — editing it
  // opens that document; the locate button asks the tree to expand
  // the ancestors and highlight this node.
  const [jumpID, setJumpID] = useState("");
  useEffect(() => setJumpID(String(documentId)), [documentId]);
  const jumpToID = () => {
    const target = Number(jumpID);
    if (!Number.isInteger(target) || target <= 0 || target === documentId) {
      setJumpID(String(documentId));
      return;
    }
    openTab({ kind: "document", title: `ID ${target}`, ref: target });
  };
  const locateInTree = () => {
    window.dispatchEvent(
      new CustomEvent("tonkago:tree-locate-document", { detail: { id: documentId } }),
    );
  };
  // Footer "Mehr" menu (ReferenceCMS-style): translation linking plus
  // window actions, opened upwards from the action footer.
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreSubmenu, setMoreSubmenuState] = useState<"none" | "translation" | "open" | "unlink" | "new" | "inherit">("none");
  // Widened view for the nested cascade checks (each level narrows
  // the literal comparison below, which TS would otherwise reject).
  const moreSubmenuLevel: string = moreSubmenu;
  // Hover intent across every cascade level: one shared timer,
  // cancelled by entering any host/submenu. 450 ms covers a slow
  // diagonal glide between levels without feeling sticky.
  const moreCloseTimerRef = useRef<number | null>(null);
  const openMoreSubmenu = useCallback((level: "translation" | "open" | "unlink" | "new" | "inherit") => {
    if (moreCloseTimerRef.current !== null) {
      window.clearTimeout(moreCloseTimerRef.current);
      moreCloseTimerRef.current = null;
    }
    setMoreSubmenuState(level);
  }, []);
  const cancelMoreSubmenuClose = useCallback(() => {
    if (moreCloseTimerRef.current !== null) {
      window.clearTimeout(moreCloseTimerRef.current);
      moreCloseTimerRef.current = null;
    }
  }, []);
  const scheduleMoreSubmenuClose = useCallback(() => {
    if (moreCloseTimerRef.current !== null) {
      window.clearTimeout(moreCloseTimerRef.current);
    }
    moreCloseTimerRef.current = window.setTimeout(() => {
      moreCloseTimerRef.current = null;
      setMoreSubmenuState("none");
    }, 450);
  }, []);
  // Entering a submenu panel itself (not just its host row) must
  // also cancel a pending close — the panel is a separate hover
  // surface once the pointer has left the host row.
  const hoverSubmenuPanel = {
    onMouseEnter: cancelMoreSubmenuClose,
    onMouseLeave: scheduleMoreSubmenuClose,
  };
  // Flip deep cascade levels: horizontally to the left when their
  // host sits in the right viewport half, vertically downward when
  // the host is high in the viewport (otherwise bottom-aligned is
  // correct — the panel grows upward). Measured once per open from
  // the hovered host rect; ReferenceCMS flips the same way.
  const [moreFlipLeft, setMoreFlipLeft] = useState(false);
  const [moreDropDown, setMoreDropDown] = useState(false);
  const maybeFlipMoreMenu = useCallback((event: { currentTarget: HTMLElement }) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setMoreFlipLeft(rect.left + rect.width / 2 > window.innerWidth / 2);
    setMoreDropDown(rect.top < window.innerHeight / 3);
  }, []);
  useEffect(() => () => {
    if (moreCloseTimerRef.current !== null) {
      window.clearTimeout(moreCloseTimerRef.current);
    }
  }, []);
  const [translationMembers, setTranslationMembers] = useState<Document[]>([]);
  const [availableLanguages, setAvailableLanguages] = useState<Language[]>([]);
  const [translationSelectorOpen, setTranslationSelectorOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
        setMoreSubmenuState("none");
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        setMoreSubmenuState("none");
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);
  const loadMoreData = useCallback(() => {
    void listDocumentTranslations(documentId)
      .then(setTranslationMembers)
      .catch((err) => pushErrorToast(t("documents.translation_action_failed"), messageOf(err)));
    void listLanguages()
      .then((rows) => setAvailableLanguages(rows.filter((row) => row.active)))
      .catch((err) => pushErrorToast(t("documents.translation_action_failed"), messageOf(err)));
  }, [documentId, t]);
  useEffect(() => {
    if (moreOpen) loadMoreData();
  }, [moreOpen, loadMoreData]);
  const linkedMembers = translationMembers.filter((member) => member.id !== documentId);
  const closeMore = () => {
    setMoreOpen(false);
    setMoreSubmenuState("none");
  };
  const openLivePage = () => {
    window.open(document?.path || "/", "_blank", "noopener");
    closeMore();
  };
  const openPreviewWindow = () => {
    window.open(previewURL, "_blank", "noopener");
    closeMore();
  };
  const openTranslationMember = (member: Document) => {
    openTab({ kind: "document", title: member.path || member.key, ref: member.id });
    closeMore();
  };
  const linkExistingTranslation = async (targetId: number) => {
    try {
      await linkDocumentTranslation(csrfToken ?? "", documentId, targetId);
      setTranslationSelectorOpen(false);
      closeMore();
      notifySuccess(t("documents.link_translation"));
    } catch (err) {
      pushErrorToast(t("documents.translation_action_failed"), messageOf(err));
    }
  };
  const unlinkTranslationMember = async (member: Document) => {
    try {
      await unlinkDocumentTranslation(csrfToken ?? "", documentId, member.id);
      loadMoreData();
      notifySuccess(t("documents.unlink"));
    } catch (err) {
      pushErrorToast(t("documents.translation_action_failed"), messageOf(err));
    }
  };
  const createTranslation = async (language: string, inherit: boolean) => {
    if (!document) return;
    try {
      // Server-side editor-style creation: mirrors the path into
      // the target-language folder (/home/en/Test → /home/de/Test),
      // copies content on inherit and links the group. Failures
      // (conflicts, rights) come back as clean domain errors.
      const created = await createDocumentTranslation(csrfToken ?? "", documentId, { language, inherit });
      notifyTreeChanged();
      closeMore();
      notifySuccess(t("documents.translation_created", { path: created.path }));
      openTab({ kind: "document", title: created.path || created.key, ref: created.id });
    } catch (err) {
      pushErrorToast(t("documents.translation_create_failed"), messageOf(err));
    }
  };
  const [settings, setSettings] = useState<DocumentSettings>(emptySettings());
  // Flat editables placed by the page template ({{ .Doc.Editable.Input ... }}):
  // name → row with type and data; the iframe editor patches them.
  const [flatEditables, setFlatEditables] = useState<Record<string, { name: string; type: string; data: Record<string, unknown> }>>({});
  const [areas, setAreas] = useState<string[]>(["content"]);
  const [brickTypes, setBrickTypes] = useState<BrickTypeView[]>([]);
  // Resume offer for an autosave draft with work the plain working
  // chain lacks (rule 3, §5.7); the value is the draft's updated_at.
  const [draftOffer, setDraftOffer] = useState<string | null>(null);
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
    let active = true;
    apiFetch("/bricks")
      .then((response) => response.json())
      .then((body: BrickTypeView[]) => { if (active) setBrickTypes(body ?? []); })
      .catch((err) => { if (active) setError(messageOf(err)); });
    return () => { active = false; };
  }, [studioLanguage]);
  const [areaData, setAreaData] = useState<Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }>>({});
  const [error, setError] = useState<string | null>(null);
  const [editableValidationError, setEditableValidationError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [emailBodyDirty, setEmailBodyDirty] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean | null>(null);
  const autoSaveEnabledRef = useRef<boolean | null>(null);
  const autoSaveSettingsRequestRef = useRef(0);
  const translateRef = useRef(t);
  translateRef.current = t;
  const refreshAutoSaveSetting = useCallback(async () => {
    const request = ++autoSaveSettingsRequestRef.current;
    try {
      const entries = await apiJson<{ key: string; value: unknown }[]>("/settings");
      const value = entries.find((entry) => entry.key === "documents.autosave_enabled")?.value;
      if (typeof value !== "boolean") throw new Error(translateRef.current("documents.autosave_setting_invalid"));
      if (request === autoSaveSettingsRequestRef.current) {
        autoSaveEnabledRef.current = value;
        setAutoSaveEnabled(value);
        return value;
      }
      return autoSaveEnabledRef.current === true;
    } catch (err) {
      if (request === autoSaveSettingsRequestRef.current) {
        autoSaveEnabledRef.current = null;
        setAutoSaveEnabled(null);
        setError(translateRef.current("AutoSave-Einstellung konnte nicht geladen werden: {error}", { error: messageOf(err) }));
      }
      return false;
    }
  }, []);

  useEffect(() => {
    if (document?.type !== "page" && document?.type !== "snippet") return;
    const refresh = () => { void refreshAutoSaveSetting(); };
    refresh();
    window.addEventListener("tonkago:settings-changed", refresh);
    return () => {
      autoSaveSettingsRequestRef.current++;
      window.removeEventListener("tonkago:settings-changed", refresh);
    };
  }, [document?.type, refreshAutoSaveSetting]);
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
        if (!await refreshAutoSaveSetting()) return;
        // AutoSave writes the private draft (rule 3): no version, the
        // explicit save or publish later discards it.
        await apiFetch(`/documents/${documentId}/draft`, { method: "PUT", body: payload }, csrfRef.current ?? "");
        committedRevisionRef.current = Math.max(committedRevisionRef.current, revision);
      },
      ({ revision }) => {
        if (autoSaveEnabledRef.current && revision <= committedRevisionRef.current && manualWritesRef.current === 0 && revision === editableRevisionRef.current && settingsRevisionRef.current === savedSettingsRevisionRef.current) {
          setDirty(tabKey, false);
        }
      },
      (err) => setError(t("documents.autosave_failed", { error: messageOf(err) })),
    );
    autoSaveQueueRef.current = queue;
    return () => {
      queue.dispose();
      if (autoSaveQueueRef.current === queue) autoSaveQueueRef.current = null;
    };
  }, [documentId, refreshAutoSaveSetting, setDirty, tabKey]);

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
    setEditableValidationError(t("documents.invalid_value", { name: name }));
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
    if (autoSaveEnabled !== true) return;
    const revision = editableRevisionRef.current;
    if (revision <= committedRevisionRef.current) return;
    const payload = JSON.stringify({ editables: buildEditablesPayload() });
    const timer = window.setTimeout(() => {
      if (editorRef.current?.validateEditables(false)) return;
      autoSaveQueueRef.current?.submit({ payload, revision });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [areaData, flatEditables, documentId, document, csrfToken, autoSaveEnabled]);

  // Resume offer: announce an autosave draft whose content differs from
  // the plain working chain; the detail response already carries it, so
  // resuming only dismisses the dialog and discarding deletes the draft.
  useEffect(() => {
    if (document?.type !== "page" && document?.type !== "snippet") return;
    let active = true;
    void getDocumentDraft(documentId)
      .then((draft) => {
        if (!active) return;
        if (draft && draft.differs === true) {
          setDraftOffer(draft.updated_at);
          return;
        }
        setDraftOffer(null);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [documentId, document, reloadKey]);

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
    try {
      if (isEditable) {
        const validation = editorRef.current ? editorRef.current.validateEditables(false) : "Dokumenteditor ist nicht verfügbar.";
        if (validation) throw new EditableValidationError(validation);
      }
      const queue = autoSaveQueueRef.current;
      if (!queue) throw new Error(t("documents.queue_unavailable"));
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
          notifySuccess(t("documents.saved_version", { version: result.version }));
        } else {
          const bodyPending = document.type === "email" && emailBodyDirty;
          notifySuccess(bodyPending
            ? t("documents.settings_saved_email_body")
            : t("settings.saved"));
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

  // discardAutoSaveDraft deletes the autosave draft and reloads the
  // document so editor and preview fall back to the working chain.
  const discardAutoSaveDraft = async () => {
    setDraftOffer(null);
    try {
      await discardDocumentDraft(csrfToken ?? "", documentId);
      setReloadKey((current) => current + 1);
      await refreshDocument().catch(() => undefined);
    } catch (err) {
      setError(messageOf(err));
    }
  };

  // sendEmail delivers the email document (testTo: Test send to one
  // address instead of the envelope recipients).
  const sendEmail = async (testTo: string) => {
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/documents/${documentId}/email/send`, {
        method: "POST",
        body: JSON.stringify({ test_to: testTo || undefined }),
      }, csrfToken ?? "");
      const result = await response.json() as { status?: string };
      if (result.status === "sent") {
        notifySuccess(t("documents.email_sent"));
      } else {
        pushToast(t("documents.email_send_failed"), "error");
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
    try {
      if (isEditable) {
        const validation = editorRef.current ? editorRef.current.validateEditables(true) : "Dokumenteditor ist nicht verfügbar.";
        if (validation) throw new EditableValidationError(validation);
      }
      const queue = autoSaveQueueRef.current;
      if (!queue) throw new Error(t("documents.queue_unavailable"));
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
        notifySuccess(t("objects.published_version", { version: result.version }));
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
      throw new Error(t("documents.save_settings_first"));
    }
    const editableRevision = editableRevisionRef.current;
    const settingsRevision = settingsRevisionRef.current;
    const queue = autoSaveQueueRef.current;
    if (!queue) throw new Error(t("documents.queue_unavailable"));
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
            notifySuccess(t("documents.restored_draft_updated", { version: result.version }));
            setDirty(tabKey, false);
            setReloadKey((current) => current + 1);
            return;
          }
        }
        notifySuccess(t("documents.restored_keep_newer", { version: result.version }));
      });
    } finally {
      manualWritesRef.current--;
      setBusy(false);
    }
  };

  const panelTabs: { key: DocumentPanel; label: string; icon: string }[] = [
    { key: "edit", label: t("common.edit"), icon: "edit" },
    ...(isPage ? [{ key: "preview" as const, label: t("common.preview"), icon: "visibility" }] : []),
    { key: "eigenschaften", label: t("extras.properties"), icon: "tune" },
    ...(isPage ? [{ key: "versionen" as const, label: "Versionen", icon: "history" }] : []),
    { key: "zeitplan", label: t("extras.schedule"), icon: "schedule" },
    { key: "abhaengigkeiten", label: t("extras.dependencies"), icon: "account_tree" },
    { key: "notizen", label: t("extras.notes"), icon: "notes" },
    { key: "tags", label: t("extras.tags"), icon: "sell" },
    { key: "workflow", label: t("workflow.title"), icon: "checklist" },
  ];

  const settingsSections = document.type === "email"
    ? [{ key: "email", icon: "mail", label: t("documents.email_settings") }]
    : [
        ...(isPage ? [{ key: "blocks", icon: "add", label: t("documents.add_areas") }] : []),
        { key: "content", icon: "tune", label: t("documents.content_settings") },
        { key: "language", icon: "language", label: t("documents.language") },
        { key: "seo", icon: "search", label: t("documents.seo") },
        { key: "navigation", icon: "menu", label: t("documents.navigation") },
      ];
  const selectedSection = settingsSections.some((item) => item.key === settingsSection)
    ? settingsSection
    : settingsSections[0].key;
  const selectedArea = areas.includes(brickArea) ? brickArea : areas[0] ?? "";

  return (
    <div className="document-tab">
      {error && <p role="alert">{error}</p>}
      {editableValidationError && <p role="alert">{editableValidationError}</p>}
      {foreignHolder && <EditLockBanner holder={foreignHolder} onTakeover={takeover} />}
      <div className="document-tab-head">
        <SectionSubnav
          items={panelTabs}
          activeKey={activePanel}
          onSelect={setActivePanel}
          ariaLabel={t("documents.sections_aria")}
          controlsId="document-panel-content"
        />
        <span className="document-id-jump">
          <span className="document-id-label">ID:</span>
          <input
            type="text"
            inputMode="numeric"
            value={jumpID}
            aria-label={t("documents.jump_to_id")}
            title={t("documents.jump_to_id")}
            onChange={(event) => setJumpID(event.target.value.replace(/[^\d]/g, ""))}
            onKeyDown={(event) => {
              if (event.key === "Enter") jumpToID();
            }}
            onBlur={() => {
              if (jumpID !== String(documentId)) jumpToID();
            }}
          />
          <button
            type="button"
            className="document-locate-button"
            aria-label={t("documents.locate_in_tree")}
            title={t("documents.locate_in_tree")}
            onClick={locateInTree}
          >
            <Icon name="my_location" aria-hidden />
          </button>
        </span>
      </div>

      <div id="document-panel-content" className="document-panel-content" role="tabpanel">
          <div className={`document-edit-layout${settingsOpen ? "" : " document-edit-layout-collapsed"}`} style={activePanel === "edit" ? undefined : { display: "none" }}>
            <div className="document-edit-main">
              <div ref={toastHostRef} className="studio-toast-host" data-studio-toast-host aria-hidden />
              {isPage && (
                <IframeLayoutEditor
                  ref={editorRef}
                  documentId={document.id}
                  areas={areas}
                  areaData={areaData}
                  onChange={changeAreaData}
                  onEditableChange={patchFlatEditable}
                  onInvalidEditable={invalidFlatEditable}
                  previewURL={previewURL}
                  reloadKey={reloadKey}
                  brickTypes={brickTypes}
                  editablesVisible={editablesVisible}
                />
              )}
              {document.type === "link" && (
                <LinkEditor
                  document={document}
                  settings={settings}
                  onPatch={patchSettings}
                  onSaved={() => notifySuccess(t("documents.link_target_saved"))}
                />
              )}
              {document.type === "email" && (
                isEmailTemplate ? (
                  <IframeLayoutEditor
                    ref={editorRef}
                    documentId={document.id}
                    areas={areas}
                    areaData={areaData}
                    onChange={changeAreaData}
                    onEditableChange={patchFlatEditable}
                    onInvalidEditable={invalidFlatEditable}
                    previewURL={previewURL}
                    reloadKey={reloadKey}
                    brickTypes={brickTypes}
                    editablesVisible={editablesVisible}
                  />
                ) : <label className="email-body-editor">
                  {t("documents.mail_body")}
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
                <p className="hint">{t("documents.folder_hint")}</p>
              )}
              {document.type === "link" && (
                <p className="hint">{t("documents.internal_link_hint")}</p>
              )}
            </div>
            {(isPage || document.type === "link" || document.type === "email") && (
              <div className="document-settings-container">
                <div className="document-settings-rail" aria-label={t("documents.settings_aria")}>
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
                    className="document-settings-eye"
                    aria-pressed={editablesVisible}
                    aria-label={t("documents.show_editables")}
                    title={t("documents.show_editables")}
                    onClick={() => setEditablesVisible((visible) => !visible)}
                  >
                    <Icon name={editablesVisible ? "visibility" : "visibility_off"} aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={settingsOpen ? t("documents.settings_collapse") : t("documents.settings_expand")}
                    aria-expanded={settingsOpen}
                    title={settingsOpen ? t("documents.settings_collapse") : t("documents.settings_expand")}
                    onClick={() => setSettingsOpen((open) => !open)}
                  >
                    <Icon name="tune" />
                  </button>
                </div>
                <aside hidden={!settingsOpen} className="document-settings-sidebar" aria-label={t("documents.settings_aria")}>
                  {selectedSection === "blocks" ? (
                    <section className="document-settings-panel">
                      <h3>{t("documents.add_areas")}</h3>
                      <p className="hint">{t("documents.drop_block_hint")}</p>
                      <label>
                        {t("documents.target_area")}
                        <select value={selectedArea} onChange={(event) => setBrickArea(event.target.value)}>
                          {areas.map((area) => <option key={area} value={area}>{area}</option>)}
                        </select>
                      </label>
                      {brickInsertError && <p role="alert">{brickInsertError}</p>}
                      {brickTypes.length === 0 && <p className="hint">{t("documents.no_bricks")}</p>}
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
            <PreviewFrame
              key={`${reloadKey}:${editablesVisible ? 1 : 0}`}
              src={`${previewURL}?r=${reloadKey}`}
              title={t("documents.preview_title", { path: document.path })}
              editablesVisible={editablesVisible}
            />
          </div>
        )}
        {activePanel === "eigenschaften" && (
          <ElementExtras kind="document" id={documentId} section="eigenschaften" />
        )}
        {activePanel === "versionen" && isPage && (
          <DocumentVersionsPanel
            documentId={documentId}
            title={t("documents.preview_title", { path: document.path })}
            onRestore={restoreVersion}
            onPublished={() => void refreshDocument()}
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
        <div className="document-preview-toolbar" role="group" aria-label={t("documents.preview_size")}>
          {previewDevices(t).map((device) => (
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
      <ActionFooter label={t("documents.actions")} info={<>
          <button
            type="button"
            className="document-footer-reload"
            aria-label={t("documents.reload_preview")}
            title={t("documents.reload_preview")}
            onClick={() => setReloadKey((current) => current + 1)}
          >
            <Icon name="refresh" aria-hidden />
          </button>
          <div className="document-more-menu" ref={moreRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => {
                setMoreOpen((open) => !open);
                setMoreSubmenuState("none");
              }}
            >
              {t("documents.more")} <Icon name={moreOpen ? "expand_less" : "expand_more"} aria-hidden />
            </button>
            {moreOpen && (
              <div className="document-more-popover" role="menu" onMouseMove={cancelMoreSubmenuClose}>
                <div
                  className={`document-more-item-host${moreSubmenu === "translation" ? " is-open" : ""}`}
                  onMouseEnter={() => openMoreSubmenu("translation")}
                  onMouseLeave={scheduleMoreSubmenuClose}
                >
                  <button type="button" className="document-more-item" aria-haspopup="menu">
                    <Icon name="translate" aria-hidden /> {t("documents.translation")} <Icon name="chevron_right" aria-hidden />
                  </button>
                  {moreSubmenu === "translation" && (
                    <div className="document-more-submenu" role="menu" {...hoverSubmenuPanel}>
                      <button
                        type="button"
                        className="document-more-item"
                        onClick={() => setTranslationSelectorOpen(true)}
                      >
                        <Icon name="link" aria-hidden /> {t("documents.translation_link_existing")}
                      </button>
                      <div
                        className={`document-more-item-host${moreSubmenuLevel === "open" ? " is-open" : ""}`}
                        onMouseEnter={(event) => { maybeFlipMoreMenu(event); openMoreSubmenu("open"); }}
                        onMouseLeave={scheduleMoreSubmenuClose}
                      >
                        <button
                          type="button"
                          className={`document-more-item${linkedMembers.length === 0 ? " is-disabled" : ""}`}
                          aria-haspopup="menu"
                          aria-disabled={linkedMembers.length === 0}
                          onClick={() => { if (linkedMembers.length > 0) openMoreSubmenu("open"); }}
                        >
                          <Icon name="folder_open" aria-hidden /> {t("documents.translation_open")} <Icon name="chevron_right" aria-hidden />
                        </button>
                        {moreSubmenuLevel === "open" && (
                          <div className={`document-more-submenu document-more-submenu-deep${moreFlipLeft ? " document-more-submenu-flipped" : ""}${moreDropDown ? " document-more-submenu-drop-down" : ""}`} role="menu" {...hoverSubmenuPanel}>
                            {linkedMembers.map((member) => (
                              <button
                                key={member.id}
                                type="button"
                                className="document-more-item"
                                onClick={() => openTranslationMember(member)}
                              >
                                <span className="document-more-member-label">{member.path || member.key}</span>
                                <span className="document-more-member-code">[{member.language || "—"}]</span>
                              </button>
                            ))}
                            {linkedMembers.length === 0 && (
                              <span className="document-more-heading">{t("documents.translation_none_linked")}</span>
                            )}
                          </div>
                        )}
                      </div>
                      <div
                        className={`document-more-item-host${moreSubmenuLevel === "unlink" ? " is-open" : ""}`}
                        onMouseEnter={(event) => { maybeFlipMoreMenu(event); openMoreSubmenu("unlink"); }}
                        onMouseLeave={scheduleMoreSubmenuClose}
                      >
                        <button
                          type="button"
                          className={`document-more-item${linkedMembers.length === 0 ? " is-disabled" : ""}`}
                          aria-haspopup="menu"
                          aria-disabled={linkedMembers.length === 0}
                          onClick={() => { if (linkedMembers.length > 0) openMoreSubmenu("unlink"); }}
                        >
                          <Icon name="link_off" aria-hidden /> {t("documents.translation_unlink")} <Icon name="chevron_right" aria-hidden />
                        </button>
                        {moreSubmenuLevel === "unlink" && (
                          <div className={`document-more-submenu document-more-submenu-deep${moreFlipLeft ? " document-more-submenu-flipped" : ""}${moreDropDown ? " document-more-submenu-drop-down" : ""}`} role="menu" {...hoverSubmenuPanel}>
                            {linkedMembers.map((member) => (
                              <button
                                key={member.id}
                                type="button"
                                className="document-more-item"
                                onClick={() => void unlinkTranslationMember(member)}
                              >
                                <span className="document-more-member-label">{member.path || member.key}</span>
                                <span className="document-more-member-code">[{member.language || "—"}]</span>
                              </button>
                            ))}
                            {linkedMembers.length === 0 && (
                              <span className="document-more-heading">{t("documents.translation_none_linked")}</span>
                            )}
                          </div>
                        )}
                      </div>
                      <div
                        className={`document-more-item-host${moreSubmenuLevel === "new" || moreSubmenuLevel === "inherit" ? " is-open" : ""}`}
                        onMouseEnter={(event) => { maybeFlipMoreMenu(event); openMoreSubmenu(moreSubmenuLevel === "inherit" ? "inherit" : "new"); }}
                        onMouseLeave={scheduleMoreSubmenuClose}
                      >
                        <button type="button" className="document-more-item" aria-haspopup="menu">
                          <Icon name="description" aria-hidden /> {t("documents.translation_new")} <Icon name="chevron_right" aria-hidden />
                        </button>
                        {(moreSubmenuLevel === "new" || moreSubmenuLevel === "inherit") && (
                          <div className={`document-more-submenu document-more-submenu-deep${moreFlipLeft ? " document-more-submenu-flipped" : ""}${moreDropDown ? " document-more-submenu-drop-down" : ""}`} role="menu" {...hoverSubmenuPanel}>
                            <div
                              className={`document-more-item-host${moreSubmenuLevel === "inherit" ? " is-open" : ""}`}
                              onMouseEnter={(event) => { maybeFlipMoreMenu(event); openMoreSubmenu("inherit"); }}
                              onMouseLeave={scheduleMoreSubmenuClose}
                            >
                              <button type="button" className="document-more-item" aria-haspopup="menu">
                                <Icon name="subdirectory_arrow_left" aria-hidden /> {t("documents.translation_new_inherit")} <Icon name="chevron_right" aria-hidden />
                              </button>
                              {moreSubmenuLevel === "inherit" && (
                                <div className={`document-more-submenu document-more-submenu-deep document-more-submenu-deepest${moreFlipLeft ? " document-more-submenu-flipped" : ""}${moreDropDown ? " document-more-submenu-drop-down" : ""}`} role="menu" {...hoverSubmenuPanel}>
                                  {availableLanguages.map((language) => (
                                    <button
                                      key={language.code}
                                      type="button"
                                      className="document-more-item"
                                      onClick={() => void createTranslation(language.code, true)}
                                    >
                                      <span className="document-more-member-label">{language.name}</span>
                                      <span className="document-more-member-code">[{language.code}]</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              className="document-more-item"
                              onClick={() => {
                                const first = availableLanguages[0];
                                if (first) void createTranslation(first.code, false);
                              }}
                            >
                              <Icon name="description" aria-hidden /> {t("documents.translation_new_empty")}
                            </button>
                            {availableLanguages.length > 1 && availableLanguages.slice(1).map((language) => (
                              <button
                                key={language.code}
                                type="button"
                                className="document-more-item"
                                onClick={() => void createTranslation(language.code, false)}
                              >
                                <span className="document-more-member-label">{language.name}</span>
                                <span className="document-more-member-code">[{language.code}]</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <button type="button" className="document-more-item" onClick={() => { setMoreSubmenuState("none"); openLivePage(); }}>
                  <Icon name="open_in_new" aria-hidden /> {t("documents.open_new_window")}
                </button>
                <button type="button" className="document-more-item" onClick={() => { setMoreSubmenuState("none"); openPreviewWindow(); }}>
                  <Icon name="visibility" aria-hidden /> {t("documents.preview_new_window")}
                </button>
              </div>
            )}
          </div>
          <strong title={document.path}>{document.path}</strong>
          <span>{document.type}</span>
          {document.published && <span className="document-published">{t("documents.published_badge")}</span>}
          {isDirty && <span>{t("common.unsaved")}</span>}
        </>}>

      <ElementSelector
        open={translationSelectorOpen}
        kinds={["document"]}
        title={t("documents.translation_link_existing")}
        onClose={() => setTranslationSelectorOpen(false)}
        onPick={(_kind, id) => void linkExistingTranslation(id)}
      />
          {document.type !== "folder" && (
            <button type="button" disabled={busy} onClick={() => void saveDocument()}>
              <Icon name="save" /> {isEditable ? t("documents.save_draft") : t("common.save")}
            </button>
          )}
          {document.type === "email" && (
            <>
              <button
                type="button"
                disabled={busy}
                title={t("documents.send_test_hint")}
                onClick={() => {
                  const testTo = window.prompt(t("documents.test_recipient_prompt"), "test@example.com");
                  if (!testTo) {
                    return;
                  }
                  void sendEmail(testTo);
                }}
              >
                <Icon name="send" /> {t("documents.send_test")}
              </button>
              <button type="button" disabled={busy} onClick={() => {
                void uiConfirm(t("documents.send_confirm", { recipients: settings.email_to }), { title: t("documents.send_email"), confirmLabel: "Senden" }).then((confirmed) => {
                  if (confirmed) {
                    void sendEmail("");
                  }
                });
              }}>
                <Icon name="send" /> {t("documents.send")}
              </button>
            </>
          )}
          <button type="button" className="primary" disabled={busy} onClick={() => void publish()}>
            <Icon name="publish" /> {t("documents.publish")}
          </button>
      </ActionFooter>
      {draftOffer && (
        <Modal
          title={t("documents.autosave_draft_title")}
          onClose={() => setDraftOffer(null)}
          footer={(
            <>
              <button type="button" onClick={() => void discardAutoSaveDraft()}>{t("common.discard")}</button>
              <button type="button" className="primary" onClick={() => setDraftOffer(null)}>{t("documents.keep_draft")}</button>
            </>
          )}
        >
          <p>
            {t("documents.autosave_draft_offer", { date: new Date(draftOffer).toLocaleString("de-DE") })}
          </p>
        </Modal>
      )}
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
  const t = useT();
  return (
    <>
      {document.type === "email" ? (
        <section className="document-settings-panel">
          <h3>{t("documents.email_settings")}</h3>
          <label>
            {t("documents.email_template")}
            <select value={settings.template.startsWith("site/emails/") ? settings.template : ""} onChange={(event) => onPatch({ template: event.target.value })}>
              <option value="">{t("documents.keep_current_body")}</option>
              {settings.template.startsWith("site/emails/") && !emailTemplates.some((template) => template.name === settings.template) && (
                <option value={settings.template}>{settings.template}</option>
              )}
              {emailTemplates.map((template) => <option key={template.name} value={template.name}>{template.label}</option>)}
            </select>
          </label>
          <p className="hint">{t("documents.template_save_hint")}</p>
          {settings.template.startsWith("site/emails/") && (
            <p className="hint">{t("documents.absolute_urls_hint")}</p>
          )}
          <label>
            {t("documents.email_subject")}
            <input value={settings.email_subject} onChange={(event) => onPatch({ email_subject: event.target.value })} />
          </label>
          <label>
            {t("documents.email_from")}
            <input value={settings.email_from} onChange={(event) => onPatch({ email_from: event.target.value })} />
          </label>
          <label>
            {t("documents.email_to")}
            <input value={settings.email_to} onChange={(event) => onPatch({ email_to: event.target.value })} />
          </label>
          <label>
            Reply-To
            <input value={settings.email_reply_to} onChange={(event) => onPatch({ email_reply_to: event.target.value })} />
          </label>
          <p className="hint">{t("documents.body_publish_hint")}</p>
        </section>
      ) : (
        <>
          <section className="document-settings-panel" hidden={section !== "content"}>
            <h3>{t("documents.content_settings")}</h3>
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
            <h3>{t("documents.language")}</h3>
            <label>
              {t("documents.language")}
              <input value={settings.language} onChange={(event) => onPatch({ language: event.target.value })} />
            </label>
            {document.type === "page" || document.type === "snippet" ? (
              <DocumentTranslationsPanel documentId={document.id} />
            ) : null}
          </section>
          <section className="document-settings-panel" hidden={section !== "seo"}>
            <h3>SEO</h3>
            <label>
              {t("documents.seo_title")}
              <input value={settings.seo_title} onChange={(event) => onPatch({ seo_title: event.target.value })} />
            </label>
            <label>
              {t("documents.seo_description")}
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
            <h3>{t("documents.navigation")}</h3>
            <label>
              {t("documents.nav_name")}
              <input value={settings.nav_name} onChange={(event) => onPatch({ nav_name: event.target.value })} />
            </label>
            <label>
              {t("documents.nav_title")}
              <input value={settings.nav_title} onChange={(event) => onPatch({ nav_title: event.target.value })} />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={settings.nav_hidden}
                onChange={(event) => onPatch({ nav_hidden: event.target.checked })}
              />
              {t("documents.hide_navigation")}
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
  const t = useT();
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
        .catch(() => setTargetPath(t("documents.target_fallback", { id: settings.link_document_id ?? "" })));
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
      <h3><Icon name="link" /> {t("documents.link_target")}</h3>
      <div className="class-groups">
        {([
          ["url", "public", "URL"],
          ["mailto", "mail", t("documents.kind_email")],
          ["document", "description", t("documents.kind_page")],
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
          <span>{mode === "url" ? "URL (http/https)" : t("documents.email_address")}</span>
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
              <small> {t("documents.linked_by_id")}{mode === "document" ? settings.link_document_id : settings.link_asset_id}</small>
            </span>
          ) : (
            <span className="hint">{t("documents.link_drop_hint")}</span>
          )}
          <button type="button" onClick={() => setSelectorOpen(true)}>
            {mode === "document" ? t("documents.pick_page") : t("documents.pick_asset")}
          </button>
        </div>
      )}
      <ElementSelector
        open={selectorOpen}
        kinds={mode === "document" ? ["document"] : ["asset"]}
        title={mode === "document" ? t("documents.link_pick_page") : t("documents.link_pick_asset")}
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
          {t("documents.save_link")}
        </button>
      </div>
    </div>
  );
}

// DocumentTranslationsPanel manages the language linking (editor-style
// translations): group members per language, link via the element
// selector, unlink per member.
function DocumentTranslationsPanel({ documentId }: { documentId: number }) {
  const t = useT();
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
        {t("documents.show_translations")}
      </button>
    );
  }

  return (
    <div className="document-translations">
      <h3>{t("documents.translations_section")}</h3>
      {error && <p role="alert">{error}</p>}
      <table className="versions-table">
        <thead>
          <tr>
            <th>{t("documents.language")}</th>
            <th>{t("common.path")}</th>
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
                    {t("documents.unlink")}
                  </button>
                ) : (
                  <span className="hint">{t("documents.this_document")}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="actions">
        <button type="button" onClick={() => setSelectorOpen(true)}>
          {t("documents.link_page")}
        </button>
        <button type="button" onClick={() => setShow(false)}>
          {t("documents.hide_translation")}
        </button>
      </div>
      <ElementSelector
        open={selectorOpen}
        kinds={["document"]}
        title={t("documents.link_translation")}
        onClose={() => setSelectorOpen(false)}
        onPick={(_kind, id) => void link(id)}
      />
    </div>
  );
}

