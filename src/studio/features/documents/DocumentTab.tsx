import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import {
  createDocumentTranslation,
  discardDocumentDraft,
  documentCache,
  getDocument,
  getDocumentDraft,
  linkDocumentTranslation,
  listDocumentAreas,
  listDocumentTranslations,
  listSites,
  publishDocument,
  restoreDocumentVersion,
  unlinkDocumentTranslation,
  unpublishDocument,
  updateDocumentSettings,
  type Document,
  type DocumentSite,
} from "../../../api/documents";
import { listLanguages, type Language } from "../../../api/languages";
import { EditLockBanner } from "../../EditLockBanner";
import { ElementExtras, type ExtrasSection } from "../../ElementExtras";
import { useAuthStore } from "../../auth/authStore";
import { openDocumentPage } from "../../documentPath";
import { useT } from "../../i18n";
import { useSdkStore } from "../../sdk/sdkStore";
import { messageOf } from "../../shared/messages";
import { publicDocumentURL, siteOfPath } from "../../shared/publicUrl";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { locateInTree as locateElement } from "../../tree/locate";
import { ActionFooter } from "../../ui/ActionFooter";
import { EditorShell } from "../../ui/EditorShell";
import { ElementIdJump } from "../../ui/ElementIdJump";
import { ElementSelector } from "../../ui/ElementSelector";
import { Icon } from "../../ui/Icon";
import { Modal } from "../../ui/Modal";
import { ReloadButton } from "../../ui/ReloadButton";
import { SectionSubnav } from "../../ui/SectionSubnav";
import { SettingsSidebar } from "../../ui/SettingsSidebar";
import { ShareLinksDialog } from "../../ui/ShareLinksDialog";
import { SplitButton } from "../../ui/SplitButton";
import { StudioButton } from "../../ui/StudioButton";
import { StudioTextarea } from "../../ui/StudioFormElements";
import { uiConfirm, uiPrompt } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { useEditLock } from "../../useEditLock";
import { registerDiscard } from "../../workspace/discardTabChanges";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { useTabPanel } from "../../workspace/useTabPanel";
import { useTabTitle } from "../../workspace/useTabTitle";
import { BrickPalette } from "./BrickPalette";
import { ContentChecks } from "./ContentChecks";
import { DocumentFolderView } from "./DocumentFolderView";
import { DocumentMoreMenu } from "./DocumentMoreMenu";
import { PreviewFrame, previewDevices, type PreviewDevice } from "./DocumentPreview";
import { DocumentPanelGroup, panelGroups } from "./DocumentPromptPanel";
import { DocumentSettingsSidebar } from "./DocumentSettingsSidebar";
import { DocumentVersionsPanel } from "./DocumentVersionsPanel";
import {
  IframeLayoutEditor,
  type AreaRule,
  type BrickTypeView,
  type IframeLayoutEditorHandle,
} from "./IframeLayoutEditor";
import { LinkEditor } from "./LinkEditor";
import { PageQuality } from "./PageQuality";
import { StageChildren } from "./StagePages";
import { createAutosaveQueue } from "./autosaveQueue";
import { DEFAULT_TEMPLATE, emptySettings, type DocumentSettings } from "./documentSettings";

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

interface Props {
  documentId: number;
}

type DocumentPanel = "edit" | "preview" | "eigenschaften" | "versionen" | ExtrasSection;

class EditableValidationError extends Error {}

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
  useTabTitle("document", documentId, document?.id === documentId ? document.path : undefined);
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

  const layoutEditor = (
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
  );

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
              {isDocument && layoutEditor}
              {document.type === "link" && (
                <LinkEditor
                  document={document}
                  settings={settings}
                  onPatch={patchSettings}
                  onSaved={() => notifySuccess(t("documents.link_target_saved"))}
                />
              )}
              {document.type === "email" && (
                isEmailTemplate ? layoutEditor : <label className="email-body-editor">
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
