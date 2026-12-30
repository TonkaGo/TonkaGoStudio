import { StageChildren } from "./StagePages";
import { ContentChecks } from "./ContentChecks";
import { PageQuality, seoLimits } from "./PageQuality";
import { showLinkDrop } from "../../ui/dragDrop";
// Document tab of the TonkaGo-Studio with section navigation, inline
// preview, editable layout, and collapsible document settings.
import { confirmTranslation, listTranslationStatus, translationPill, type TranslationStatusRow } from "../translations/translationStatus";
import { ShareLinksDialog } from "../../ui/ShareLinksDialog";
import { SplitButton } from "../../ui/SplitButton";
import { StudioButton } from "../../ui/StudioButton";
import { registerDiscard } from "../../workspace/discardTabChanges";
import { useT } from "../../i18n";
import { openDocumentPage } from "../../documentPath";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import { getAsset, type Asset } from "../../../api/assets";
import {
  documentCache,
  type CacheAction,
  type PageCache,
  createDocumentTranslation,
  discardDocumentDraft,
  getDocument,
  getDocumentDraft,
  listDocumentAreas,
  listDocumentTranslations,
  listSites,
  linkDocumentTranslation,
  publishDocument,
  unpublishDocument,
  restoreDocumentVersion,
  unlinkDocumentTranslation,
  updateDocumentSettings,
  type Document,
  type DocumentSite,
} from "../../../api/documents";
import { publicDocumentURL, siteOfPath } from "../../shared/publicUrl";
import { listLanguages, type Language } from "../../../api/languages";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { IframeLayoutEditor, type AreaRule, type BrickTypeView, type IframeLayoutEditorHandle } from "./IframeLayoutEditor";
import { DocumentVersionsPanel } from "./DocumentVersionsPanel";
import { DocumentFolderView } from "./DocumentFolderView";
import { DocumentMoreMenu } from "./DocumentMoreMenu";
import { useAuthStore } from "../../auth/authStore";
import { useTabsStore } from "../../workspace/tabsStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabPanel } from "../../workspace/useTabPanel";
import { messageOf } from "../../shared/messages";
import { ElementExtras, type ExtrasSection } from "../../ElementExtras";
import { ElementSelector } from "../../ui/ElementSelector";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { useEditLock } from "../../useEditLock";
import { EditLockBanner } from "../../EditLockBanner";
import { SectionSubnav } from "../../ui/SectionSubnav";
import { SettingsSidebar, SidebarFact, SidebarGroup } from "../../ui/SettingsSidebar";
import { StudioField, StudioInput, StudioSearchInput, StudioSwitch, StudioTextarea } from "../../ui/StudioFormElements";
import { ElementIdJump } from "../../ui/ElementIdJump";
import { Icon } from "../../ui/Icon";
import { ActionFooter } from "../../ui/ActionFooter";
import { uiConfirm, uiPrompt } from "../../ui/dialogs";
import { Modal } from "../../ui/Modal";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { StudioSelect } from "../../ui/StudioSelect";
import { EditorShell } from "../../ui/EditorShell";
import { createAutosaveQueue } from "./autosaveQueue";
import { ReloadButton } from "../../ui/ReloadButton";
import { useSdkStore } from "../../sdk/sdkStore";
import { DocumentPanelGroup, panelGroups } from "./DocumentPromptPanel";
import { locateInTree as locateElement } from "../../tree/locate";

type FlatEditables = Record<string, { name: string; type: string; data: Record<string, unknown> }>;
type AreaData = Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }>;

// splitEditables sorts stored rows into brick areas and flat editables.
function splitEditables(editables: { name: string; type: string; data?: unknown }[]): { flats: FlatEditables; stored: AreaData } {
  const flats: Record<string, { name: string; type: string; data: Record<string, unknown> }> = {};
  for (const editable of editables) {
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
  const stored: Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }> = {};
  for (const editable of editables) {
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
  return { flats, stored };
}

// Link target modes of a link document (editor-style): external URL,
// mailto: address or an internal reference to a document/asset by ID —
// internal targets resolve at read time so moves keep URLs alive.
type LinkMode = "url" | "mailto" | "document" | "asset";

interface Props {
  documentId: number;
}

type DocumentPanel = "edit" | "preview" | "eigenschaften" | "versionen" | ExtrasSection;
type PreviewDevice = "mobile-landscape" | "mobile-portrait" | "tablet" | "desktop";

class EditableValidationError extends Error {}

const DEFAULT_TEMPLATE = "site/documents/default.html";
const previewDevices = (t: (text: string) => string): { key: PreviewDevice; label: string; title: string; icon: string }[] => [
  { key: "mobile-landscape", label: t("documents.device_mobile_landscape"), title: t("documents.device_mobile_landscape_title"), icon: "stay_current_landscape" },
  { key: "mobile-portrait", label: t("documents.device_mobile_portrait"), title: t("documents.device_mobile_portrait_title"), icon: "smartphone" },
  { key: "tablet", label: t("documents.device_tablet"), title: t("documents.device_tablet_title"), icon: "tablet_mac" },
  { key: "desktop", label: t("documents.device_desktop"), title: t("documents.device_desktop_title"), icon: "desktop_windows" },
];

// DocumentSettings is the settings form state of a document tab (SEO,
// Navigation, Template, the link target of link documents and the mail
// envelope of email documents).
interface DocumentSettings {
  template: string;
  controller: string;
  static_enabled: boolean;
  static_lifetime_minutes: number;
  static_generated_at: string | null;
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
  email_cc: string;
  email_bcc: string;
}

const emptySettings = (template = DEFAULT_TEMPLATE): DocumentSettings => ({
  template,
  controller: "",
  static_enabled: false,
  static_lifetime_minutes: 0,
  static_generated_at: null,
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
  email_cc: "",
  email_bcc: "",
});

// PreviewFrame toggles the editor-style editable outline inside the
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
            outline: 1px dashed #9aa3ab !important; outline-offset: 2px;
          }
          html.tonkago-editables-visible [data-tonkago-editable]:hover,
          html.tonkago-editables-visible [data-tonkago-editable]:focus-within {
            outline-color: #7c3aed !important;
          }
          html.tonkago-editables-visible [data-tonkago-editable]::after {
            content: attr(data-tonkago-editable);
            position: absolute; left: 0; top: -1.15em;
            padding: 1px 5px; border-radius: 3px;
            background: #6b7280; color: #fff;
            font: 10px/1.4 system-ui, sans-serif; white-space: nowrap;
            opacity: 1;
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
  const tabActive = useTabsStore((state) => state.activeKey === tabKey);
  const openTab = useOpenTab();
  const isDirty = useTabsStore((state) => state.tabs.some((tab) => tab.key === tabKey && tab.dirty));
  const { foreignHolder, takeover } = useEditLock("document", documentId);
  // Sites (root path + main domain) for the shareable URL in the copy
  // menu ("Copy full path").
  const [sites, setSites] = useState<DocumentSite[]>([]);
  useEffect(() => {
    void listSites().then(setSites).catch(() => setSites([]));
  }, []);
  // Success feedback goes through the global toast stack instead of
  // an inline banner, so saving never shifts the editor layout down.
  const pushToast = useToastStore((state) => state.push);
  const notifySuccess = useCallback((message: string) => pushToast(message, "success"), [pushToast]);

  const [document, setDocument] = useState<Document | null>(null);
  const [activePanel, setActivePanel] = useTabPanel<DocumentPanel>("document", documentId, "edit");
  // Toast anchor: while this document editor is visible, the global
  // ToastStack portals into the edit area (lower corner above the
  // footer, beside the collapsible settings sidebar) instead of
  // covering the action buttons at the window edge.
  const toastHostRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    // Only this tab's own host is marked; the ToastStack picks the
    // first visible marked host (inactive document tabs are hidden).
    const host = activePanel === "edit" ? toastHostRef.current : null;
    if (!host) return;
    host.dataset.studioToastActive = "true";
    return () => {
      delete host.dataset.studioToastActive;
    };
  }, [activePanel, document]);
  // Folders, links and e-mails have fewer sections than a page.
  useEffect(() => {
    if (!document) return;
    const isPage = document.type === "document" || document.type === "snippet";
    const missing = isPage ? [] : ["preview", "versionen", ...(document.type === "folder" ? ["zeitplan"] : [])];
    if (missing.includes(activePanel)) setActivePanel("edit", { replace: true });
  }, [activePanel, document, setActivePanel]);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [warmOnPublish, setWarmOnPublish] = useState(false);
  const [settingsSection, setSettingsSection] = useState("content");
  // Bundle prompt panels (Integration.DocumentPanels), e.g. AI page builder.
  const allDocumentPanels = useSdkStore((state) => state.documentPanels);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const documentPanels = allDocumentPanels.filter((panel) => !panel.permission || hasPermission(panel.permission));
  const [brickArea, setBrickArea] = useState("");

  const editorRef = useRef<IframeLayoutEditorHandle>(null);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>("desktop");
 // Eye toggle (editor-style): outline every editable on the page.
  const [editablesVisible, setEditablesVisible] = useState(false);
 // ID jumper (editor-style, shared ElementIdJump): editing the ID
  // opens that document; the locate button asks the tree to expand
  // the ancestors and highlight this node.
  const jumpToID = (target: number) => {
    openTab({ kind: "document", title: `ID ${target}`, ref: target });
  };
  const locateInTree = () => locateElement("document", documentId);
 // Footer "Mehr" menu (editor-style): translation linking plus
  // window actions, opened upwards from the action footer.
  const [translationMembers, setTranslationMembers] = useState<Document[]>([]);
  const [availableLanguages, setAvailableLanguages] = useState<Language[]>([]);
  const [allLanguages, setAllLanguages] = useState<Language[]>([]);
  const [translationSelectorOpen, setTranslationSelectorOpen] = useState(false);
  const loadMoreData = useCallback(() => {
    void listDocumentTranslations(documentId)
      .then(setTranslationMembers)
      .catch((err) => pushErrorToast(t("documents.translation_action_failed"), messageOf(err)));
    void listLanguages()
      .then((rows) => setAvailableLanguages(rows.filter((row) => row.active)))
      .catch((err) => pushErrorToast(t("documents.translation_action_failed"), messageOf(err)));
  }, [documentId, t]);
  // Settings language picker needs the full (incl. inactive) list;
  // the "Mehr" menu keeps its active-only set via loadMoreData.
  useEffect(() => {
    let cancelled = false;
    void listLanguages()
      .then((rows) => { if (!cancelled) setAllLanguages(rows); })
      .catch(() => { /* picker falls back to presets */ });
    return () => { cancelled = true; };
  }, []);
  const linkedMembers = translationMembers.filter((member) => member.id !== documentId);
  const [shareLinksOpen, setShareLinksOpen] = useState(false);
  const openLivePage = () => {
    openDocumentPage(document?.path || "/");
  };
  const openPreviewWindow = () => {
    window.open(`${previewURL}?mode=view`, "_blank", "noopener");
  };
  const openTranslationMember = (member: Document) => {
    openTab({ kind: "document", title: member.path || member.key, ref: member.id });
  };
  const linkExistingTranslation = async (targetId: number) => {
    try {
      if (!document) return;
      if (settings.language !== document.language) throw new Error(t("documents.save_language"));
      const target = await getDocument(targetId);
      if (target.id === documentId || target.type !== document.type || target.site_id !== document.site_id || target.language === document.language) {
        throw new Error(t("documents.link_mismatch"));
      }
      if (!await uiConfirm(`${document.path} [${document.language}] ↔ ${target.path} [${target.language}]`, { title: t("documents.link_translation") })) return;
      await linkDocumentTranslation(csrfToken ?? "", documentId, targetId);
      loadMoreData();
      setTranslationSelectorOpen(false);
      notifySuccess(t("documents.link_translation"));
    } catch (err) {
      pushErrorToast(t("documents.translation_action_failed"), messageOf(err));
    }
  };
  const unlinkTranslationMember = async (member: Document) => {
    try {
      if (!await uiConfirm(`${document?.path} ↔ ${member.path} [${member.language}]`, { title: t("documents.translation_unlink"), confirmLabel: t("documents.unlink") })) return;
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
      if (settings.language !== document.language) throw new Error(t("documents.save_language"));
      // Server-side editor-style creation: mirrors the path into
      // the target-language folder (/home/en/Test → /home/de/Test),
      // copies content on inherit and links the group. Failures
      // (conflicts, rights) come back as clean domain errors.
      const created = await createDocumentTranslation(csrfToken ?? "", documentId, { language, inherit });
      notifyTreeChanged();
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
  // Template rules per area (allowed bricks, limit), reported by the
  // editor after each preview load.
  const [areaRules, setAreaRules] = useState<Record<string, AreaRule>>({});
  const [brickTypes, setBrickTypes] = useState<BrickTypeView[]>([]);
  // Bumped after theme files changed (new bricks appear in the palette).
  const [brickTypesVersion, setBrickTypesVersion] = useState(0);
  // Resume offer for an autosave draft with work the plain working
  // chain lacks (rule 3, §5.7); the value is the draft's updated_at.
  const [draftOffer, setDraftOffer] = useState<string | null>(null);
  const [documentTemplates, setDocumentTemplates] = useState<{ name: string; label: string }[]>([]);
  const [emailTemplates, setEmailTemplates] = useState<{ name: string; label: string }[]>([]);
  const [documentControllers, setDocumentControllers] = useState<{ key: string; template: string; site_key?: string; has_page: boolean; has_form: boolean; default: boolean }[]>([]);

  // Selectable document templates come from the active theme (editor
  // style, site-scoped when the document has a site); the current
  // value stays selectable even when the theme no longer provides it.
  const templateScope = document?.site_id ? `?site_id=${document.site_id}` : "";
  useEffect(() => {
    apiFetch(`/document-templates${templateScope}`)
      .then((response) => response.json())
      .then((body: { name: string; label: string }[]) => setDocumentTemplates(body ?? []))
      .catch(() => setDocumentTemplates([]));
  }, [templateScope]);
  useEffect(() => {
    apiFetch(`/email-templates${templateScope}`)
      .then((response) => response.json())
      .then((body: { name: string; label: string }[]) => setEmailTemplates(body))
      .catch((err) => pushErrorToast(messageOf(err)));
  }, [templateScope]);
  // Registered template controllers of this document's site
  // (document-level selection in the settings, independent of the
  // template — like assigning a controller action to a document).
  useEffect(() => {
    const params = new URLSearchParams();
    if (document?.site_id) params.set("site_id", String(document.site_id));
    const qs = params.toString();
    apiFetch(`/controllers${qs ? `?${qs}` : ""}`)
      .then((response) => response.json())
      .then((body: { key: string; template: string; site_key?: string; has_page: boolean; has_form: boolean; default: boolean }[]) => setDocumentControllers(body ?? []))
      .catch((err) => pushErrorToast(messageOf(err)));
  }, [document?.site_id]);
  // The brick registry lives on disk server-side; the studio reads it
  // through the API (extension labels drive the toolbars).
  useEffect(() => {
    let active = true;
    apiFetch("/bricks")
      .then((response) => response.json())
      .then((body: BrickTypeView[]) => { if (active) setBrickTypes(body ?? []); })
      .catch((err) => { if (active) pushErrorToast(messageOf(err));; });
    return () => { active = false; };
  }, [studioLanguage, brickTypesVersion]);
  const [areaData, setAreaData] = useState<Record<string, { bricks: { id: string; type: string; data: Record<string, unknown> }[] }>>({});
  const [busy, setBusy] = useState(false);
  const [emailBodyDirty, setEmailBodyDirty] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean | null>(null);
  // Staged property changes flush inside the page save (same
  // action + dirty/versioning flow as editables — no separate
  // properties save button).
  const propertiesSaveRef = useRef<(() => Promise<void>) | null>(null);
  const onPropertiesDirtyChange = useCallback((dirty: boolean) => {
    if (dirty) setDirty(tabKey, true);
  }, [setDirty, tabKey]);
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
        pushErrorToast(translateRef.current("documents.autosave_setting_failed", { error: messageOf(err) }));
      }
      return false;
    }
  }, []);

  // Crop/marker applies request a preview reload, but the reload must
  // wait for the autosave draft write (the server preview renders the
  // draft overlay): reloading instantly shows the pre-apply state.
  // The queue's onSaved callback bumps the key once persisted.
  const previewRefreshTargetRef = useRef<{ name: string; brickId?: string } | null>(null);
  const requestPreviewRefresh = useCallback((name: string, brickId?: string) => {
    if (autoSaveEnabledRef.current === true) {
      previewRefreshTargetRef.current = { name, brickId };
      return;
    }
    void editorRef.current?.refreshEditable(name, brickId);
  }, []);

  useEffect(() => {
    if (document?.type !== "document" && document?.type !== "snippet") return;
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
  // The newest editor content for callbacks that outlive a render (an AI
  // request takes a while).
  const qualityRevision = useMemo(() => ({ areaData, flatEditables, reloadKey }), [areaData, flatEditables, reloadKey]);
  const areaDataRef = useRef<AreaData>(areaData);
  areaDataRef.current = areaData;
  const flatEditablesRef = useRef<FlatEditables>(flatEditables);
  flatEditablesRef.current = flatEditables;
  // Content the last draft write covered, and the state before the last
  // AI request (undo).
  const draftRevisionRef = useRef(0);
  const ownDraftRef = useRef(false);
  const beforeAIRef = useRef<{ areas: AreaData; flats: FlatEditables } | null>(null);
  const baseVersionRef = useRef<number | undefined>(undefined);
  const editableRevisionRef = useRef(0);
  const committedRevisionRef = useRef(0);
  const manualWritesRef = useRef(0);
  const settingsRevisionRef = useRef(0);
  const savedSettingsRevisionRef = useRef(0);
  const csrfRef = useRef(csrfToken);
  csrfRef.current = csrfToken;
  const autoSaveQueueRef = useRef<ReturnType<typeof createAutosaveQueue<{ payload: ReturnType<typeof buildEditablesPayload>; revision: number }>> | null>(null);

  useEffect(() => {
    const queue = createAutosaveQueue(
      async ({ payload, revision }: { payload: ReturnType<typeof buildEditablesPayload>; revision: number }) => {
        if (revision <= committedRevisionRef.current) return;
        if (!await refreshAutoSaveSetting()) return;
        // AutoSave writes the private draft (rule 3): no version, the
        // explicit save or publish later discards it.
        await apiFetch(`/documents/${documentId}/draft`, { method: "PUT", body: JSON.stringify({ editables: payload, base_version: baseVersionRef.current }) }, csrfRef.current ?? "");
        committedRevisionRef.current = Math.max(committedRevisionRef.current, revision);
      },
      () => {
        // Autosave only secures a private draft — it deliberately
        // does NOT clear the dirty flag. Only an explicit save or
        // publish does, so closing the tab always warns while
        // unpublished changes exist (the draft stays resumable).
        if (previewRefreshTargetRef.current) {
          const target = previewRefreshTargetRef.current;
          previewRefreshTargetRef.current = null;
          void editorRef.current?.refreshEditable(target.name, target.brickId);
        }
      },
      (err) => pushErrorToast(t("documents.autosave_failed", { error: messageOf(err) })),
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
    const flatEditables = flatEditablesRef.current;
    const editables = Object.entries(areaDataRef.current).map(([name, content]) => ({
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
  const patchFlatEditable = (name: string, type: string, patch: Record<string, unknown>, removed: string[] = []) => {
    editableRevisionRef.current++;
    setFlatEditables((current) => {
      const existing = current[name];
      const row = existing ?? { name, type, data: {} };
      const next = { ...current, [name]: { ...row, type, data: { ...row.data, ...patch } } };
      for (const key of removed) delete next[key];
      return next;
    });
    setDirty(tabKey, true);
    const validationMessage = editorRef.current?.validateEditables(false) ?? null;
    if (validationMessage) pushErrorToast(validationMessage);
  };

  const invalidFlatEditable = (name: string) => {
    editableRevisionRef.current++;
    setDirty(tabKey, true);
    pushErrorToast(t("documents.invalid_value", { name }));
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
   ;
    const loaded = await getDocument(documentId, { workingEditables: true });
    if (isCurrent && !isCurrent()) return;
    baseVersionRef.current = loaded.base_version;
    setDocument(loaded);
    setSettings({
      ...emptySettings(loaded.template || DEFAULT_TEMPLATE),
      controller: loaded.controller || "",
      static_enabled: loaded.static_enabled ?? false,
      static_lifetime_minutes: loaded.static_lifetime_minutes ?? 0,
      static_generated_at: loaded.static_generated_at ?? null,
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
      email_cc: loaded.email_cc ?? "",
      email_bcc: loaded.email_bcc ?? "",
    });
    const { flats, stored } = splitEditables(loaded.editables);
    setFlatEditables(flats);
    setEmailBodyDirty(false);

    void listDocumentAreas(loaded.template || "", loaded.site_id)
      .then((body) => setAreas(body.areas ?? ["content"]))
      .catch(() => setAreas(["content"]));

    setAreaData(stored);
  }, [documentId]);

  useEffect(() => {
    void refreshDocument().catch((err) => pushErrorToast(messageOf(err)));
  }, [refreshDocument]);

  useEffect(() => {
    if (document?.type !== "document" && document?.type !== "snippet") return;
    return registerDiscard(tabKey, async () => {
      const queue = autoSaveQueueRef.current;
      if (!queue) throw new Error(t("documents.queue_unavailable"));
      await queue.run(async () => {
        await discardDocumentDraft(csrfRef.current ?? "", documentId);
        // A debounce timer may have submitted another autosave during DELETE.
        queue.dispose();
      });
    });
  }, [document?.type, documentId, tabKey, t]);

  // AutoSave effect: debounced draft write for pages and snippets.
  useEffect(() => {
    const isDocumentType = document !== null && (document.type === "document" || document.type === "snippet");
    if (!isDocumentType) {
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
    const payload = buildEditablesPayload();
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
    if (document?.type !== "document" && document?.type !== "snippet") return;
    // Written by this editor: nothing to resume.
    if (ownDraftRef.current) return;
    let active = true;
    void getDocumentDraft(documentId)
      .then((draft) => {
        if (!active) return;
        if (draft && draft.differs === true) {
          setDraftOffer(draft.updated_at);
          // The editor shows content nobody saved yet.
          setDirty(tabKey, true);
          return;
        }
        setDraftOffer(null);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [documentId, document, reloadKey]);

  if (!document) {
    return <div className="document-tab" />;
  }

  const patchSettings = (patch: Partial<typeof settings>) => {
    settingsRevisionRef.current++;
    setSettings((current) => ({ ...current, ...patch }));
    setDirty(tabKey, true);
  };

  const isDocument = document.type === "document" || document.type === "snippet";
  const isEmailTemplate = document.type === "email" && document.template.startsWith("site/emails/");
  const isEditable = isDocument || isEmailTemplate;
  const previewURL = `${import.meta.env.VITE_API_BASE_URL ?? ""}/admin/api/v1/documents/${documentId}/preview`;

  const saveDocument = async (): Promise<boolean> => {
    const settingsRevision = settingsRevisionRef.current;
    const editableRevision = editableRevisionRef.current;
    let saved = false;
    manualWritesRef.current++;
    setDirty(tabKey, true);
    setBusy(true);
   ;
    try {
      if (isEditable) {
        const validation = editorRef.current ? editorRef.current.validateEditables(false) : t("documents.editor_unavailable");
        if (validation) throw new EditableValidationError(validation);
      }
      const queue = autoSaveQueueRef.current;
      if (!queue) throw new Error(t("documents.queue_unavailable"));
      await queue.run(async () => {
        // Staged properties persist in the same save (versioned
        // with the page, like editables) — flush first so a
        // property conflict fails the whole save atomically-ish.
        if (propertiesSaveRef.current) {
          await propertiesSaveRef.current();
        }
        if (isEditable) {
          const validation = editorRef.current ? editorRef.current.validateEditables(false) : t("documents.editor_unavailable");
          if (validation) throw new EditableValidationError(validation);
        }
        if (!isEditable || settingsRevision !== savedSettingsRevisionRef.current) {
          const updated = await updateDocumentSettings(csrfToken ?? "", documentId, settings, baseVersionRef.current);
          setDocument(updated);
          savedSettingsRevisionRef.current = settingsRevision;
        }
        if (isEditable) {
          const validation = editorRef.current ? editorRef.current.validateEditables(false) : t("documents.editor_unavailable");
          if (validation) throw new EditableValidationError(validation);
          const response = await apiFetch(`/documents/${documentId}/save`, {
            method: "POST",
            body: JSON.stringify({ editables: buildEditablesPayload(), base_version: baseVersionRef.current }),
          }, csrfToken ?? "");
          const result = await response.json() as { version: number };
          baseVersionRef.current = result.version;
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
      saved = true;
    } catch (err) {
      if (err instanceof EditableValidationError) {
        pushErrorToast(err.message);
      } else {
        pushErrorToast(messageOf(err));
       ;
      }
    } finally {
      manualWritesRef.current--;
      setBusy(false);
    }
    return saved;
  };

  // writeDraft puts the editor content into the private draft of the user
  // (no version); bundles and the preview work on it.
  const writeDraft = async () => {
    const queue = autoSaveQueueRef.current;
    if (!queue) throw new Error(t("documents.queue_unavailable"));
    await queue.run(async () => {
      const revision = editableRevisionRef.current;
      await apiFetch(`/documents/${documentId}/draft`, {
        method: "PUT",
        body: JSON.stringify({ editables: buildEditablesPayload(), base_version: baseVersionRef.current }),
      }, csrfRef.current ?? "");
      committedRevisionRef.current = Math.max(committedRevisionRef.current, revision);
      draftRevisionRef.current = revision;
      ownDraftRef.current = true;
    });
  };

  const showContent = (areas: AreaData, flats: FlatEditables) => {
    areaDataRef.current = areas;
    flatEditablesRef.current = flats;
    setAreaData(areas);
    setFlatEditables(flats);
  };

  // prepareAI hands the current editor content to the AI and remembers it.
  const prepareAI = async (): Promise<boolean> => {
    try {
      const validation = editorRef.current ? editorRef.current.validateEditables(false) : t("documents.editor_unavailable");
      if (validation) throw new Error(validation);
      const before = { areas: areaDataRef.current, flats: flatEditablesRef.current };
      await writeDraft();
      beforeAIRef.current = before;
      return true;
    } catch (err) {
      pushErrorToast(messageOf(err));
      return false;
    }
  };

  // applyAI takes over what the AI wrote into the draft as unsaved
  // changes. Edits the user made meanwhile win outside of that area.
  const applyAI = async (area: string) => {
    const loaded = await getDocument(documentId, { workingEditables: true });
    const { flats, stored } = splitEditables(loaded.editables);
    if (editableRevisionRef.current === draftRevisionRef.current) {
      showContent(stored, flats);
    } else {
      const name = `areas:${area}`;
      showContent({ ...areaDataRef.current, [name]: stored[name] ?? { bricks: [] } }, flatEditablesRef.current);
      await writeDraft();
    }
    setDirty(tabKey, true);
    setReloadKey((current) => current + 1);
  };

  const undoAI = async () => {
    const before = beforeAIRef.current;
    if (!before) return;
    beforeAIRef.current = null;
    try {
      showContent(before.areas, before.flats);
      await writeDraft();
      setDirty(tabKey, true);
      setReloadKey((current) => current + 1);
    } catch (err) {
      pushErrorToast(messageOf(err));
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
      setDirty(tabKey, false);
    } catch (err) {
      pushErrorToast(messageOf(err));;
    }
  };

  // sendEmail delivers the email document (testTo: Test send to one
  // address instead of the envelope recipients).
  const sendEmail = async (testTo: string, recipients?: { to: string; cc: string; bcc: string }) => {
    setBusy(true);
   ;
    try {
      const response = await apiFetch(`/documents/${documentId}/email/send`, {
        method: "POST",
        body: JSON.stringify({ test_to: testTo || undefined, recipients }),
      }, csrfToken ?? "");
      const result = await response.json() as { status?: string };
      if (result.status === "sent") {
        notifySuccess(t("documents.email_sent"));
      } else {
        pushToast(t("documents.email_send_failed"), "error");
      }
    } catch (err) {
      pushErrorToast(messageOf(err));;
    } finally {
      setBusy(false);
    }
  };

  // Both ways to send use what is on screen: open changes are saved first.
  const sendTest = async () => {
    const testTo = await uiPrompt(t("documents.test_recipient_prompt"), "test@example.com", { title: t("documents.send_test") });
    if (!testTo || (isDirty && !(await saveDocument()))) return;
    await sendEmail(testTo);
  };
  const sendToRecipients = async () => {
    const recipients = [settings.email_to, settings.email_cc, settings.email_bcc].map((value) => value.trim()).filter(Boolean).join(", ");
    const confirmed = await uiConfirm(t("documents.send_confirm", { recipients }), { title: t("documents.send_email"), confirmLabel: t("documents.send") });
    if (!confirmed || (isDirty && !(await saveDocument()))) return;
    // The server sends only when these are still the stored addresses.
    await sendEmail("", { to: settings.email_to, cc: settings.email_cc, bcc: settings.email_bcc });
  };

  const publish = async () => {
    const settingsRevision = settingsRevisionRef.current;
    const editableRevision = editableRevisionRef.current;
    manualWritesRef.current++;
    setDirty(tabKey, true);
    setBusy(true);
   ;
    try {
      if (isEditable) {
        const validation = editorRef.current ? editorRef.current.validateEditables(true) : t("documents.editor_unavailable");
        if (validation) throw new EditableValidationError(validation);
      }
      const queue = autoSaveQueueRef.current;
      if (!queue) throw new Error(t("documents.queue_unavailable"));
      await queue.run(async () => {
        if (isEditable) {
          const validation = editorRef.current ? editorRef.current.validateEditables(true) : t("documents.editor_unavailable");
          if (validation) throw new EditableValidationError(validation);
        }
        if (!isEditable || settingsRevision !== savedSettingsRevisionRef.current) {
          const updated = await updateDocumentSettings(csrfToken ?? "", documentId, settings, baseVersionRef.current);
          setDocument(updated);
          savedSettingsRevisionRef.current = settingsRevision;
        }
        if (isEditable) {
          const validation = editorRef.current ? editorRef.current.validateEditables(true) : t("documents.editor_unavailable");
          if (validation) throw new EditableValidationError(validation);
        }
        const result = await publishDocument(csrfToken ?? "", documentId, buildEditablesPayload(), baseVersionRef.current);
        baseVersionRef.current = result.version;
        committedRevisionRef.current = Math.max(committedRevisionRef.current, editableRevision);
        notifySuccess(t("objects.published_version", { version: result.version }));
        if (warmOnPublish && document.type === "document") {
          try {
            const status = await documentCache(documentId, "warm", csrfToken ?? "");
            if (status.stored) notifySuccess(t("documents.cache_warmed"));
            else pushErrorToast(t(`documents.cache_${status.reason || "skipped"}`));
          } catch {
            pushErrorToast(t("documents.cache_skipped"));
          }
        }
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
      if (err instanceof EditableValidationError) {
        pushErrorToast(err.message);
      } else {
        pushErrorToast(messageOf(err));
       ;
      }
    } finally {
      manualWritesRef.current--;
      setBusy(false);
    }
  };

  // unpublish takes the page offline and keeps its content in the editor.
  // Open changes are saved first: the new version would outdate their draft.
  const unpublish = async () => {
    if (isDirty && !(await saveDocument())) return;
    const queue = autoSaveQueueRef.current;
    if (!queue) return;
    manualWritesRef.current++;
    setBusy(true);
    try {
      await queue.run(async () => {
        const { version } = await unpublishDocument(csrfToken ?? "", documentId);
        // A gap means that somebody else saved: keep the old base, so the
        // next save reports the conflict.
        if (baseVersionRef.current !== undefined && version === baseVersionRef.current + 1) baseVersionRef.current = version;
        setDocument((current) => current && { ...current, published: false });
        notifySuccess(t("objects.withdrawn_version", { version }));
      });
      notifyTreeChanged();
    } catch (err) {
      pushErrorToast(messageOf(err));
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
        const result = await restoreDocumentVersion(csrfToken ?? "", documentId, version, baseVersionRef.current);
        baseVersionRef.current = result.version;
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

  // The first panel hosts either the folder overview or the editor.
  const isFolder = document.type === "folder";
  const panelTabs: { key: DocumentPanel; label: string; icon: string }[] = [
    { key: "edit", label: isFolder ? t("folder.overview") : t("common.edit"), icon: isFolder ? "grid_view" : "edit" },
    ...(isDocument ? [{ key: "preview" as const, label: t("common.preview"), icon: "visibility" }] : []),
    { key: "eigenschaften", label: t("extras.properties"), icon: "tune" },
    ...(isDocument ? [{ key: "versionen" as const, label: t("documents.versions"), icon: "history" }] : []),
    ...(isFolder ? [] : [{ key: "zeitplan" as const, label: t("extras.schedule"), icon: "schedule" }]),
    { key: "abhaengigkeiten", label: t("extras.dependencies"), icon: "account_tree" },
    { key: "notizen", label: t("extras.notes"), icon: "notes" },
    { key: "tags", label: t("extras.tags"), icon: "sell" },
  ];

  const settingsSections = document.type === "email"
    ? [{ key: "email", icon: "mail", label: t("documents.email_settings") }]
    : isFolder
    ? [{ key: "navigation", icon: "menu", label: t("documents.navigation") }]
    : [
        ...(isDocument ? [{ key: "blocks", icon: "add", label: t("documents.add_areas") }] : []),
        { key: "content", icon: "tune", label: t("documents.content_settings") },
        { key: "language", icon: "language", label: t("documents.language") },
        { key: "seo", icon: "search", label: t("documents.seo") },
        { key: "navigation", icon: "menu", label: t("documents.navigation") },
        ...(isDocument ? panelGroups(documentPanels).map((group) => ({ key: `panel:${group.key}`, icon: group.icon, label: group.label })) : []),
      ];
  const selectedSection = settingsSections.some((item) => item.key === settingsSection)
    ? settingsSection
    : settingsSections[0].key;
  const selectedArea = areas.includes(brickArea) ? brickArea : areas[0] ?? "";

  return (
    <EditorShell className="document-tab" header={<>
                  {foreignHolder && <EditLockBanner holder={foreignHolder} onTakeover={takeover} />}
      <div className="document-tab-head">
        <SectionSubnav
          items={panelTabs}
          activeKey={activePanel}
          onSelect={setActivePanel}
          ariaLabel={t("documents.sections_aria")}
          controlsId="document-panel-content"
        />
        <ElementIdJump
          kind="document"
          elementId={documentId}
          path={typeof window === "undefined" ? document.path : publicDocumentURL(document.path, sites, window.location)}
          onJump={jumpToID}
          onLocate={locateInTree}
        />
      </div>
    </>} footer={<>
      <ActionFooter label={t("documents.actions")} info={<>
          <ReloadButton label={t("documents.reload_preview")} onReload={() => setReloadKey((current) => current + 1)} />
          <DocumentMoreMenu
            onOpen={loadMoreData}
            currentDocument={document}
            linkedMembers={linkedMembers}
            availableLanguages={availableLanguages.filter((row) => row.code !== document.language && !linkedMembers.some((member) => member.language === row.code))}
            onLinkExisting={() => setTranslationSelectorOpen(true)}
            onOpenMember={openTranslationMember}
            onUnlinkMember={(member) => void unlinkTranslationMember(member)}
            onCreateTranslation={(language, inherit) => void createTranslation(language, inherit)}
            onOpenLivePage={openLivePage}
            onOpenPreviewWindow={openPreviewWindow}
            onShareLinks={() => setShareLinksOpen(true)}
            onSendTest={document.type === "email" && !busy ? () => void sendTest() : undefined}
          />
          {document.type === "document" && (
            <PageQuality settings={settings}>
              {onIssues => <ContentChecks onIssues={onIssues} read={() => editorRef.current?.qualityDocument() ?? null}
                site={document.site_id} path={document.path} revision={qualityRevision} />}
            </PageQuality>
          )}
          <strong title={document.path}>{document.path}</strong>
          <span>{document.type}</span>
          {document.published && !isFolder && <span className="document-published">{t("documents.published_badge")}</span>}
          {isDirty && <span>{t("common.unsaved")}</span>}
        </>}>

      <ElementSelector
        open={translationSelectorOpen}
        kinds={["document"]}
        title={t("documents.translation_link_existing")}
        onClose={() => setTranslationSelectorOpen(false)}
        onPick={(_kind, id) => void linkExistingTranslation(id)}
      />
          {/* Folders are always live: their settings are only saved. */}
          {isFolder ? (
            <StudioButton variant="primary" disabled={busy} onClick={() => void saveDocument()}>
              <Icon name="save" /> {t("common.save")}
            </StudioButton>
          ) : (
            <>
              <StudioButton icon="save" disabled={busy} onClick={() => void saveDocument()}>
                {isEditable ? t("documents.save_draft") : t("common.save")}
              </StudioButton>
              <SplitButton icon="publish" variant="primary" disabled={busy} onClick={() => void publish()} menuLabel={t("documents.more_publish_actions")}
                items={document.published ? [{ label: t("tree.unpublish"), icon: "unpublished", onClick: () => void unpublish() }] : []}>
                {t("documents.save_and_publish")}
              </SplitButton>
            </>
          )}
      </ActionFooter>
    </>}>
      {shareLinksOpen && <ShareLinksDialog kind="document" id={documentId} path={document.path} onClose={() => setShareLinksOpen(false)} />}
      <div id="document-panel-content" className="document-panel-content" role="tabpanel">
          <div className={`document-edit-layout${settingsOpen ? "" : " document-edit-layout-collapsed"}`} style={activePanel === "edit" ? undefined : { display: "none" }}>
            <div className="document-edit-main">
              <div ref={toastHostRef} className="studio-toast-host" data-studio-toast-host="active" aria-hidden />
              {isDocument && (
                <IframeLayoutEditor
                  ref={editorRef}
                  documentId={document.id}
                  areas={areas}
                  areaData={areaData}
                  onChange={changeAreaData}
                  onEditableChange={patchFlatEditable}
                  onInvalidEditable={invalidFlatEditable}
                  onPreviewRefresh={requestPreviewRefresh}
                  previewURL={previewURL}
                  reloadKey={reloadKey}
                  brickTypes={brickTypes}
                  editablesVisible={editablesVisible}
                  onAreaRules={setAreaRules}
                  emailPlaceholders={document.type === "email"}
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
                  onPreviewRefresh={requestPreviewRefresh}
                    previewURL={previewURL}
                    reloadKey={reloadKey}
                    brickTypes={brickTypes}
                    editablesVisible={editablesVisible}
                    onAreaRules={setAreaRules}
                    emailPlaceholders={document.type === "email"}
                  />
                ) : <label className="email-body-editor">
                  {t("documents.mail_body")}
                  <StudioTextarea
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
                <DocumentFolderView folderId={documentId} folderPath={document.path} />
              )}
              {document.type === "link" && (
                <p className="hint">{t("documents.internal_link_hint")}</p>
              )}
            </div>
            {(isDocument || isFolder || document.type === "link" || document.type === "email") && (
              <SettingsSidebar
                label={t("documents.settings_aria")}
                open={settingsOpen}
                onOpenChange={setSettingsOpen}
                activeSection={selectedSection}
                onSectionChange={setSettingsSection}
                expandLabel={t("documents.settings_expand")}
                collapseLabel={t("documents.settings_collapse")}
                footerButton={!isFolder && (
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
                )}
                sections={settingsSections.map((item) => ({
                  key: item.key,
                  label: item.label,
                  icon: item.icon,
                  content: item.key.startsWith("panel:") ? (() => {
                    const group = panelGroups(documentPanels).find((entry) => `panel:${entry.key}` === item.key);
                    return group ? (
                      <DocumentPanelGroup
                        panels={group.panels}
                        documentId={documentId}
                        language={document.language ?? ""}
                        areas={areas}
                        areaRules={areaRules}
                        brickTypes={brickTypes}
                        prepare={prepareAI}
                        undo={undoAI}
                        onChanged={async (panel, area) => {
                          if (panel.mode !== "page") {
                            await applyAI(area);
                            return;
                          }
                          await refreshDocument();
                          setBrickTypesVersion((current) => current + 1);
                          setReloadKey((current) => current + 1);
                        }}
                      />
                    ) : null;
                  })() : item.key === "blocks" ? (
                    <BrickPalette
                      areas={areas}
                      selectedArea={selectedArea}
                      rule={areaRules[selectedArea]}
                      placed={areaData[`areas:${selectedArea}`]?.bricks.length ?? 0}
                      brickTypes={brickTypes}
                      onAreaChange={setBrickArea}
                      onAdd={(key) => {
                        if (!selectedArea || !editorRef.current?.addBrick(selectedArea, key)) {
                          pushErrorToast(t("documents.target_area_unavailable"));
                        }
                      }}
                    />
                  ) : (
                    <DocumentSettingsSidebar
                      document={document}
                      settings={settings}
                      documentTemplates={documentTemplates}
                      emailTemplates={emailTemplates}
                      documentControllers={documentControllers}
                      languages={allLanguages}
                      onPatch={patchSettings}
                      section={item.key}
                      defaultSender={siteOfPath(document.path, sites).site?.effective_mail_from ?? ""}
                      busy={busy}
                      warmOnPublish={warmOnPublish}
                      setWarmOnPublish={setWarmOnPublish}
                      onSendEmail={() => void sendToRecipients()}
                    />
                  ),
                }))}
              />
            )}
          </div>
        {activePanel === "preview" && isDocument && (
          <div className="document-preview-stage" data-device={previewDevice}>
            <PreviewFrame
              key={`${reloadKey}:${editablesVisible ? 1 : 0}`}
              src={`${previewURL}?mode=view&r=${reloadKey}`}
              title={t("documents.preview_title", { path: document.path })}
              editablesVisible={editablesVisible}
            />
          </div>
        )}
        {activePanel === "eigenschaften" && (
          <ElementExtras kind="document" id={documentId} section="eigenschaften" onPropertiesDirtyChange={onPropertiesDirtyChange} propertiesSaveRef={propertiesSaveRef} />
        )}
        {activePanel === "versionen" && isDocument && (
          <DocumentVersionsPanel
            documentId={documentId}
            title={t("documents.preview_title", { path: document.path })}
            onRestore={restoreVersion}
            onPublished={() => void refreshDocument()}
            documentBusy={busy}
          />
        )}
        {activePanel === "zeitplan" && (
          <ElementExtras kind="document" id={documentId} section="zeitplan"
            scheduleActions={document.type === "document" && <StageChildren key={documentId} parent={document} />} />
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
      </div>
      {activePanel === "preview" && isDocument && (
        <div className="document-preview-toolbar">
          <div className="document-preview-devices" role="group" aria-label={t("documents.preview_size")}>
            {previewDevices(t).map((device) => (
              <button
                key={device.key}
                type="button"
                aria-pressed={previewDevice === device.key}
                title={device.title}
                className={previewDevice === device.key ? "document-preview-size-active" : ""}
                onClick={() => setPreviewDevice(device.key)}
              >
                <Icon name={device.icon} aria-hidden />
                <span>{device.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {draftOffer && tabActive && (
        <Modal
          title={t("documents.autosave_draft_title")}
          onClose={() => setDraftOffer(null)}
          footer={(
            <>
              <button type="button" onClick={() => void discardAutoSaveDraft()}>{t("common.discard")}</button>
              <StudioButton variant="primary" onClick={() => setDraftOffer(null)}>{t("documents.keep_draft")}</StudioButton>
            </>
          )}
        >
          <p>
            {t("documents.autosave_draft_offer", { date: new Date(draftOffer).toLocaleString(studioLanguage || undefined) })}
          </p>
        </Modal>
      )}
    </EditorShell>
  );
}

// Icon per brick key (bricks carry no icon of their own); unknown
// project bricks fall back to a neutral block symbol.
const BRICK_ICONS: Record<string, string> = {
  button: "smart_button",
  gallery: "photo_library",
  grid: "grid_view",
  headline: "title",
  image: "image",
  link: "link",
  slider: "view_carousel",
  text: "notes",
  richtext: "article",
  wysiwyg: "edit_note",
  video: "movie",
};

const KNOWN_BRICK_CATEGORIES = ["text", "media", "layout", "navigation", "form", "commerce"];

function brickIcon(key: string): string {
  return BRICK_ICONS[key] ?? BRICK_ICONS[key.split(/[/_-]/).pop() ?? ""] ?? "widgets";
}

function BrickPalette({
  areas,
  selectedArea,
  rule,
  placed,
  brickTypes: allBrickTypes,
  onAreaChange,
  onAdd,
}: {
  areas: string[];
  selectedArea: string;
  rule?: AreaRule;
  placed: number;
  brickTypes: BrickTypeView[];
  onAreaChange: (area: string) => void;
  onAdd: (key: string) => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  // The template decides which bricks an area takes and how many.
  const brickTypes = rule?.allowed ? allBrickTypes.filter((brick) => rule.allowed?.includes(brick.key)) : allBrickTypes;
  const full = !!rule && rule.limit > 0 && placed >= rule.limit;
  const visible = needle
    ? brickTypes.filter((brick) => `${brick.label} ${brick.key} ${brick.description ?? ""}`.toLowerCase().includes(needle))
    : brickTypes;
  // Group by brick.json category in first-seen order; bricks without
  // one share a trailing group.
  const groups: { category: string; bricks: BrickTypeView[] }[] = [];
  for (const brick of visible) {
    const category = brick.category?.trim() ?? "";
    let group = groups.find((entry) => entry.category === category);
    if (!group) {
      group = { category, bricks: [] };
      groups.push(group);
    }
    group.bricks.push(brick);
  }
  groups.sort((a, b) => Number(a.category === "") - Number(b.category === ""));
  const categoryLabel = (category: string) => {
    if (!category) return t("documents.brick_category_other");
    if (KNOWN_BRICK_CATEGORIES.includes(category)) return t(`documents.brick_category_${category}`);
    return category.charAt(0).toUpperCase() + category.slice(1);
  };
  const renderItem = (brick: BrickTypeView) => (
    <button
      key={brick.key}
      type="button"
      className="brick-palette-item"
      draggable={!full}
      disabled={full}
      title={brick.description || brick.label}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/tonkago-brick-type", brick.key);
        event.dataTransfer.effectAllowed = "copy";
      }}
      onClick={() => onAdd(brick.key)}
    >
      <span className="brick-palette-icon"><Icon name={brick.icon || brickIcon(brick.key)} aria-hidden /></span>
      <span className="brick-palette-text">
        <strong>{brick.label || brick.key}</strong>
        {brick.description && <small>{brick.description}</small>}
      </span>
      <Icon name="drag_indicator" className="brick-palette-grip" aria-hidden />
    </button>
  );
  return (
    <>
      <SidebarGroup>
        <StudioField label={t("documents.target_area")}>
          <StudioSelect value={selectedArea} options={areas.map((area) => ({ value: area, label: area }))} onChange={onAreaChange} />
          {rule && rule.limit > 0 && <p className="hint">{t("documents.area_limit_hint", { placed: String(placed), limit: String(rule.limit) })}</p>}
        </StudioField>
        {brickTypes.length > 6 && (
          <StudioSearchInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            clearLabel={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
      </SidebarGroup>
      <SidebarGroup title={t("documents.bricks_title")} aside={<span className="studio-pill">{visible.length}</span>}>
        {brickTypes.length === 0 && <p className="hint">{t("documents.no_bricks")}</p>}
        {groups.map((group) => (
          <div key={group.category || "_"} className="brick-palette-group">
            {groups.length > 1 && <h4 className="brick-palette-group-title">{categoryLabel(group.category)}</h4>}
            <div className="brick-palette">
              {group.bricks.map((brick) => renderItem(brick))}
            </div>
          </div>
        ))}
        <p className="hint sidebar-hint"><Icon name="info" aria-hidden /> {t("documents.drop_block_hint")}</p>
      </SidebarGroup>
    </>
  );
}

// Character counter for SEO fields: neutral up to the recommendation,
// warning above it.
function LengthHint({ value, max }: { value: string; max: number }) {
  const length = value.length;
  return <span className={`sidebar-counter${length > max ? " is-over" : ""}`}>{length} / {max}</span>;
}

function DocumentSettingsSidebar({
  document,
  settings,
  documentTemplates,
  emailTemplates,
  documentControllers,
  languages,
  onPatch,
  section,
  defaultSender,
  busy,
  onSendEmail,
  warmOnPublish,
  setWarmOnPublish,
}: {
  document: Document;
  settings: DocumentSettings;
  documentTemplates: { name: string; label: string }[];
  emailTemplates: { name: string; label: string }[];
  documentControllers: { key: string; template: string; site_key?: string; has_page: boolean; has_form: boolean; default: boolean }[];
  languages: Language[];
  onPatch: (patch: Partial<DocumentSettings>) => void;
  section: string;
  defaultSender: string;
  busy: boolean;
  onSendEmail: () => void;
  warmOnPublish: boolean;
  setWarmOnPublish: (enabled: boolean) => void;
}) {
  const t = useT();
  const controllerOptions = [
    { value: "", label: t("documents.controller_default") },
    ...documentControllers.filter((c) => c.key !== settings.template).map((c) => ({ value: c.key, label: c.key })),
  ];
  if (document.type === "email") {
    return (
      <>
        <SidebarGroup title={t("documents.email_message")} icon="mail">
          <StudioField label={t("documents.email_subject")}>
            <StudioInput value={settings.email_subject} onChange={(event) => onPatch({ email_subject: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_from")} hint={t("documents.email_from_hint")}>
            <StudioInput value={settings.email_from} placeholder={defaultSender} onChange={(event) => onPatch({ email_from: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_to")} hint={t("documents.email_to_hint")}>
            <StudioInput value={settings.email_to} onChange={(event) => onPatch({ email_to: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_cc")}>
            <StudioInput value={settings.email_cc} onChange={(event) => onPatch({ email_cc: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_bcc")}>
            <StudioInput value={settings.email_bcc} onChange={(event) => onPatch({ email_bcc: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_reply_to")}>
            <StudioInput value={settings.email_reply_to} onChange={(event) => onPatch({ email_reply_to: event.target.value })} />
          </StudioField>
          <p className="hint">{t("documents.body_publish_hint")}</p>
        </SidebarGroup>
        <SidebarGroup title={t("documents.send_email")} icon="send">
          <button type="button" className="document-prompt-send" disabled={busy || settings.email_to.trim() === ""} onClick={onSendEmail}>
            <Icon name="send" aria-hidden /> {t("documents.send_now")}
          </button>
          <p className="hint">{t(settings.email_to.trim() === "" ? "documents.send_needs_recipient" : "documents.send_now_hint")}</p>
        </SidebarGroup>
        <SidebarGroup title={t("documents.configuration")} icon="tune">
          <StudioField label={t("documents.email_template")} hint={t("documents.template_save_hint")}>
            <StudioSelect
              searchable
              missingLabel={t("documents.template_missing")}
              value={settings.template.startsWith("site/emails/") ? settings.template : ""}
              options={[
                { value: "", label: t("documents.keep_current_body") },
                ...emailTemplates.map((template) => ({
                  value: template.name,
                  label: template.name.endsWith(".inky.html")
                    ? "Foundation Inky - " + template.label.replace(/\.inky$/, "")
                    : template.label,
                })),
              ]}
              onChange={(value) => onPatch({ template: value })}
            />
          </StudioField>
          {settings.template.startsWith("site/emails/") && <p className="hint">{t("documents.absolute_urls_hint")}</p>}
          <StudioField label={t("documents.controller")} hint={t("documents.controller_hint")}>
            <StudioSelect
              searchable
              missingLabel={t("documents.template_missing")}
              value={settings.controller}
              options={controllerOptions}
              onChange={(value) => onPatch({ controller: value })}
            />
          </StudioField>
        </SidebarGroup>
      </>
    );
  }
  if (section === "content") {
    return (
      <>
        <SidebarGroup title={t("documents.configuration")} icon="tune">
          <StudioField label={t("documents.template")} hint={t("documents.template_save_hint")}>
            <StudioSelect
              searchable
              missingLabel={t("documents.template_missing")}
              value={settings.template}
              options={documentTemplates.map((template) => ({ value: template.name, label: template.name }))}
              onChange={(value) => onPatch({ template: value })}
            />
          </StudioField>
          {document.type === "document" && (
            <StudioField label={t("documents.controller")} hint={t("documents.controller_hint")}>
              <StudioSelect
                searchable
                missingLabel={t("documents.template_missing")}
                value={settings.controller}
                options={controllerOptions}
                onChange={(value) => onPatch({ controller: value })}
              />
            </StudioField>
          )}
        </SidebarGroup>
        {document.type === "document" && (
          <SidebarGroup title={t("documents.static_generator")} icon="bolt">
            <div className="studio-setting">
              <div>
                <strong>{t("documents.static_enabled")}</strong>
              </div>
              <StudioSwitch
                checked={settings.static_enabled}
                ariaLabel={t("documents.static_enabled")}
                onChange={(checked) => onPatch({ static_enabled: checked })}
              />
            </div>
            <StudioField label={t("documents.static_lifetime_minutes")}>
              <StudioInput
                type="number"
                min={0}
                disabled={!settings.static_enabled}
                value={String(settings.static_lifetime_minutes)}
                onChange={(event) => onPatch({ static_lifetime_minutes: parseInt(event.target.value, 10) || 0 })}
              />
            </StudioField>
            <PageCachePanel document={document} busy={busy} warm={warmOnPublish} setWarm={setWarmOnPublish} />
          </SidebarGroup>
        )}
      </>
    );
  }
  if (section === "language") {
    return (
      <>
        <SidebarGroup>
          <StudioField label={t("documents.language")}>
            <LanguagePicker
              value={settings.language}
              onChange={(code) => onPatch({ language: code })}
              languages={languages}
              filterable
              ariaLabel={t("documents.language")}
            />
          </StudioField>
        </SidebarGroup>
        {(document.type === "document" || document.type === "snippet") && (
          <DocumentTranslationsPanel documentId={document.id} revision={document} />
        )}
      </>
    );
  }
  if (section === "seo") {
    return (
      <SidebarGroup>
        <StudioField label={t("documents.seo_title")} hint={<LengthHint value={settings.seo_title} max={seoLimits.seo_title} />}>
          <StudioInput value={settings.seo_title} onChange={(event) => onPatch({ seo_title: event.target.value })} />
        </StudioField>
        <StudioField label={t("documents.seo_description")} hint={<LengthHint value={settings.seo_description} max={seoLimits.seo_description} />}>
          <StudioTextarea value={settings.seo_description} onChange={(event) => onPatch({ seo_description: event.target.value })} rows={4} />
        </StudioField>
        <StudioField label="Canonical">
          <StudioInput value={settings.seo_canonical} placeholder="https://…" onChange={(event) => onPatch({ seo_canonical: event.target.value })} />
        </StudioField>
        <StudioField label="Robots">
          <StudioInput value={settings.seo_robots} placeholder="index, follow" onChange={(event) => onPatch({ seo_robots: event.target.value })} />
        </StudioField>
      </SidebarGroup>
    );
  }
  if (section === "navigation") {
    return (
      <SidebarGroup>
        <StudioField label={t("documents.nav_name")}>
          <StudioInput value={settings.nav_name} onChange={(event) => onPatch({ nav_name: event.target.value })} />
        </StudioField>
        <StudioField label={t("documents.nav_title")}>
          <StudioInput value={settings.nav_title} onChange={(event) => onPatch({ nav_title: event.target.value })} />
        </StudioField>
        <div className="studio-setting">
          <div><strong>{t("documents.hide_navigation")}</strong></div>
          <StudioSwitch
            checked={settings.nav_hidden}
            ariaLabel={t("documents.hide_navigation")}
            onChange={(checked) => onPatch({ nav_hidden: checked })}
          />
        </div>
      </SidebarGroup>
    );
  }
  return null;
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
   ;
    try {
      await updateDocumentSettings(csrfToken ?? "", document.id, settings);
      onSaved();
    } catch (err) {
      pushErrorToast(messageOf(err));;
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
          <StudioInput
            value={url}
            placeholder={mode === "url" ? "https://example.com" : "name@example.com"}
            onChange={(event) => setURL(event.target.value)}
          />
        </label>
      )}
      {(mode === "document" || mode === "asset") && (
        <div
          className="link-dropzone"
          onDragOver={showLinkDrop}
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
            <div className="actions">
        <StudioButton variant="primary" disabled={busy} onClick={() => void save()}>
          {t("documents.save_link")}
        </StudioButton>
      </div>
    </div>
  );
}

// DocumentTranslationsPanel manages the language linking (editor-style
// translations): group members per language, link via the element
// selector, unlink per member.
function DocumentTranslationsPanel({ documentId, revision }: { documentId: number; revision: unknown }) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [members, setMembers] = useState<Document[] | null>(null);
  const [states, setStates] = useState<TranslationStatusRow[]>([]);
  const [selectorOpen, setSelectorOpen] = useState(false);

  const load = () => {
    void listDocumentTranslations(documentId)
      .then(setMembers)
      .catch((err) => pushErrorToast(messageOf(err)));
    void listTranslationStatus({ documentId })
      .then((list) => setStates(list.rows))
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, revision]);

  const link = async (targetId: number) => {
    try {
      await linkDocumentTranslation(csrfToken ?? "", documentId, targetId);
      setSelectorOpen(false);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const unlink = async (targetId: number) => {
    try {
      await unlinkDocumentTranslation(csrfToken ?? "", documentId, targetId);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const others = (members ?? []).filter((member) => member.id !== documentId);
  // Of a source all languages, of a translation only its own state.
  const own = states.find((row) => row.document_id === documentId);
  const missing = states.filter((row) => row.source_id === documentId && row.status === "missing");
  const confirm = async (row: TranslationStatusRow) => {
    try {
      await confirmTranslation(csrfToken ?? "", row);
      useToastStore.getState().push(t("translation_status.confirmed", { path: row.path }), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
    load();
  };
  const stateOf = (row: TranslationStatusRow | undefined) => row && (
    <>
      <span className={`studio-pill ${translationPill[row.status]}`}>{t("translation_status." + row.status)}</span>
      {row.document_id !== 0 && row.status !== "current" && (
        <StudioButton icon="check"
          variant="icon-button"
          aria-label={t("translation_status.confirm")}
          title={t("translation_status.confirm")}
          onClick={() => void confirm(row)} />
      )}
    </>
  );
  return (
    <SidebarGroup
      title={t("documents.translations_section")}
      icon="translate"
      aside={(
        <button type="button" className="sidebar-link-button" onClick={() => setSelectorOpen(true)}>
          <Icon name="add_link" aria-hidden /> {t("documents.link_page")}
        </button>
      )}
    >
      {members === null ? (
        <p className="hint">{t("common.loading")}</p>
      ) : others.length === 0 ? (
        <p className="sidebar-empty">{t("documents.no_translations")}</p>
      ) : (
        <ul className="sidebar-list">
          {others.map((member) => (
            <li key={member.id}>
              <span className="sidebar-list-badge">{member.language || "—"}</span>
              <span className="sidebar-list-text" title={member.path}>{member.path}</span>
              {stateOf(states.find((row) => row.document_id === member.id && row.source_id === documentId))}
              <StudioButton icon="link_off"
                variant="icon-button"
                aria-label={t("documents.unlink")}
                title={t("documents.unlink")}
                onClick={() => void unlink(member.id)} />
            </li>
          ))}
        </ul>
      )}
      {(own || missing.length > 0) && (
        <ul className="sidebar-list">
          {own && (
            <li>
              <span className="sidebar-list-badge">{own.language}</span>
              <span className="sidebar-list-text">{t("translation_status.this_page")}</span>
              {stateOf(own)}
            </li>
          )}
          {missing.map((row) => (
            <li key={row.language}>
              <span className="sidebar-list-badge">{row.language}</span>
              <span className="sidebar-list-text" />
              {stateOf(row)}
            </li>
          ))}
        </ul>
      )}
      <ElementSelector
        open={selectorOpen}
        kinds={["document"]}
        title={t("documents.link_translation")}
        onClose={() => setSelectorOpen(false)}
        onPick={(_kind, id) => void link(id)}
      />
    </SidebarGroup>
  );
}

function PageCachePanel({ document, busy, warm, setWarm }: {
  document: Document;
  busy: boolean;
  warm: boolean;
  setWarm: (enabled: boolean) => void;
}) {
  const t = useT();
  const csrf = useAuthStore((s) => s.csrfToken);
  const toast = useToastStore((s) => s.push);
  const [status, setStatus] = useState<PageCache | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setStatus(null);
    void documentCache(document.id).then((info) => {
      if (active) setStatus(info);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [document]);

  if (!status) return failed ? <p className="hint">{t("documents.cache_failed")}</p> : null;
  const run = async (action: CacheAction) => {
    if (action === "site" && !await uiConfirm(t("documents.cache_confirm", { site: status.site }))) return;
    setPending(true);
    try {
      const info = await documentCache(document.id, action, csrf ?? "");
      setStatus(info);
      if (action === "warm" && !info.stored) pushErrorToast(t(`documents.cache_${info.reason || "skipped"}`));
      else toast(t(action === "warm" ? "documents.cache_warmed" : "documents.cache_cleared"), "success");
    } catch {
      pushErrorToast(t("documents.cache_failed"));
    } finally {
      setPending(false);
    }
  };
  const disabled = busy || pending;
  const blocked = !!status.reason && !["skipped", "unpublished"].includes(status.reason);
  return <>
    <SidebarFact label={t("documents.cache_mode")}>{t(`documents.cache_${status.mode}`)}</SidebarFact>
    <SidebarFact label={t("documents.static_last_generated")}>
      {status.generated_at ? new Date(status.generated_at).toLocaleString() : t("documents.static_never")}
    </SidebarFact>
    {status.reason && <p className="hint">{t(`documents.cache_${status.reason}`)}</p>}
    {status.can_page && <>
      {(!blocked || warm) && <div className="studio-setting">
        <strong>{t("documents.cache_after")}</strong>
        <StudioSwitch checked={warm} ariaLabel={t("documents.cache_after")} onChange={setWarm} />
      </div>}
      <button type="button" className="document-prompt-send" disabled={disabled || blocked || !document.published} onClick={() => void run("warm")}>{t("documents.cache_warm")}</button>
      <button type="button" className="document-prompt-send" disabled={disabled} onClick={() => void run("clear")}>{t("documents.cache_clear")}</button>
    </>}
    {status.can_site && <button type="button" className="document-prompt-send" disabled={disabled} onClick={() => void run("site")}>{t("documents.cache_site")}</button>}
  </>;
}
