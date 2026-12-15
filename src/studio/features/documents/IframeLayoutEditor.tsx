// Iframe layout editor: renders the document preview (real site HTML +
// CSS) inside an iframe and overlays editing controls on the areas and
// bricks (same-origin). Structural changes mutate the React state; the
// iframe DOM is updated directly so no reload is needed. Speichern posts
// the draft; the iframe reload shows the persisted state.
//
// Bricks are identified by data-brick-id on the DOM element, so the
// injected controls never hold stale positional closures: every handler
// resolves the brick by id at event time, and inject() only processes
// elements that have not been decorated yet.
import { t } from "../../i18n";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { apiJson } from "../../../api/client";
import {
  ensureAssetFolderPath,
  getAsset,
  uploadAsset,
  type Asset,
} from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import { getObject } from "../../../api/endpoints";
import type { WysiwygStyle } from "../../../api/documents";
import { ElementSelector, type ElementSelectorKind } from "../../ui/ElementSelector";
import { BrickSettingsModal } from "./BrickSettingsModal";
import { LinkEditModal, readLinkValues, type LinkValues } from "./LinkEditModal";
import { ImageEditableModal } from "./ImageEditableModal";
import { useAuthStore } from "../../auth/authStore";
import { useTabsStore } from "../../workspace/tabsStore";
import { getTonkaIcon } from "../../ui/tonka-icons";

const iconFontURL = new URL("../../ui/material-symbols-subset.woff2", import.meta.url).href;

function editorIcon(doc: Document, name: string): HTMLSpanElement {
  const icon = doc.createElement("span");
  icon.className = "tonkago-editor-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = getTonkaIcon(name);
  return icon;
}

// The single ReferenceCMS-style field menu button: every media
// field (image/video/pdf/...) gets this same element in its
// top-right corner — filled or empty — opening its own menu.
// Styling lives in the injected editor stylesheet under
// .tonkago-editor-icon-btn (studio UI purple).
function editorMenuButton(doc: Document, opts: { title: string; icon?: string; glyph?: string }): HTMLButtonElement {
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = "tonkago-media-menu-btn tonkago-editor-icon-btn";
  if (opts.glyph) {
    btn.textContent = opts.glyph;
  } else {
    btn.appendChild(editorIcon(doc, opts.icon ?? "more_horiz"));
  }
  btn.title = opts.title;
  btn.setAttribute("aria-label", opts.title);
  return btn;
}

function assetAltText(metadata: Asset["metadata"], languages: string[]): string {
  const raw = metadata?.alt;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "";
  const alternatives = raw as Record<string, unknown>;
  for (const candidate of languages) {
    const value = alternatives[candidate];
    if (typeof value === "string" && value.trim()) return value;
  }
  if (languages.length > 0) return "";
  const fallback = Object.entries(alternatives)
    .sort(([left], [right]) => left.localeCompare(right))
    .find(([, value]) => typeof value === "string" && value.trim());
  return typeof fallback?.[1] === "string" ? fallback[1] : "";
}

function assetTitleText(metadata: Asset["metadata"]): string {
  return typeof metadata?.title === "string" ? metadata.title : "";
}
import { attachInlineEditable } from "./inlineEditable";
import { attachMultiselectEditable } from "./editableMultiselect";
import { attachEditableTable } from "./editableTable";
import { attachNumericDateEditable, type NumericDateKind, type NumericDateState } from "./editableNumericDate";
import { attachRelationEditable, type RelationTarget } from "./editableRelation";
import { attachVideoEditable } from "./editableVideo";
import { attachEmbedEditable } from "./editableEmbed";
import { createMediaZone } from "./mediaZone";
import { moveBlockItem, parseBlockItemIDs } from "./editableBlock";
import { localDateTimeValue, scheduledBlockInterval } from "./scheduledBlock";
import { uiAlert, uiConfirm, uiPrompt } from "../../ui/dialogs";
import { pushErrorToast } from "../../ui/toastStore";

interface BrickInstance {
  id: string;
  type: string;
  data: Record<string, unknown>;
  visible_from?: string;
  visible_until?: string;
}

// BrickField mirrors the manifest field of a brick extension.
export interface BrickField {
  name: string;
  label?: string;
  type: string;
  options?: { value: string; label: string }[];
  toolbar?: unknown;
  allowed?: ElementSelectorKind[];
  allowed_asset_types?: string[];
  allowed_document_types?: string[];
  allowed_object_types?: string[];
  allowed_classes?: string[];
  max_items?: number;
}

import { buildWysiwygEditor, parseWysiwygToolbar } from "../../wysiwyg";

// BrickTypeView is one registered brick type as served by GET /bricks.
export interface BrickTypeView {
  key: string;
  label: string;
  description?: string;
  fields: BrickField[];
  settings?: BrickField[];
}

export interface IframeLayoutEditorHandle {
  addBrick: (area: string, type: string) => boolean;
  validateEditables: (publish: boolean) => string | null;
  numericDefaults: () => { name: string; type: NumericDateKind; data: { value: number | string | null } }[];
  setEditablesVisible: (visible: boolean) => void;
  refreshEditable: (name: string, brickId?: string) => Promise<void>;
}

interface Props {
  documentId: number;
  areas: string[];
  areaData: Record<string, { bricks: BrickInstance[] }>;
  onChange: (areaData: Record<string, { bricks: BrickInstance[] }>) => void;
  onEditableChange: (name: string, type: string, patch: Record<string, unknown>) => void;
  onInvalidEditable?: (name: string) => void;
  onPreviewRefresh?: (name: string, brickId?: string) => void;
  previewURL: string;
  reloadKey: number;
  brickTypes: BrickTypeView[];
  editablesVisible?: boolean;
}

// isImageDrag reports whether the drag carries an image asset (folders
// and non-image files are not valid image drops).
const isImageDrag = (event: DragEvent): boolean => {
  const data = event.dataTransfer;
  if (!data || !data.types.includes("text/tonkago-asset")) {
    return false;
  }
  const mime = data.getData("text/tonkago-asset-mime");
  return mime === "" || mime.startsWith("image/");
};

// isBuiltInEditableKind reports whether the marker type is one of the
// core editable types with a dedicated editor branch in injectEditable.
// Custom editable types (disk-loaded bundles) carry their widget as
// data-tonkago-editor-kind and fall back to the generic widget.
function isBuiltInEditableKind(kind: string): boolean {
  return ["input", "textarea", "wysiwyg", "image", "link", "select", "core/checkbox", "core/multiselect", "core/table", "core/numeric", "core/date", "core/pdf", "core/video", "core/snippet", "core/renderlet", "core/relation", "core/relations", "core/block", "core/embed"].includes(kind);
}

// parseInternalTarget extracts the element of an internal link target
// (`/_tonkago/document/<id>` or `/asset/<id>`); other targets are external.
function parseInternalTarget(target: string): { kind: "document" | "asset"; id: number } | null {
  const match = /^\/(?:_tonkago\/document|asset)\/(\d+)/.exec(target);
  if (!match) return null;
  return { kind: target.startsWith("/asset/") ? "asset" : "document", id: Number(match[1]) };
}

interface LinkEditState {
  values: LinkValues;
  apply: (next: LinkValues) => void;
}

interface ImageEditState {
  assetId: number;
  mode: "crop" | "hotspots";
  data: Record<string, unknown>;
  apply: (patch: Record<string, unknown>) => void;
}

export const IframeLayoutEditor = forwardRef<IframeLayoutEditorHandle, Props>(function IframeLayoutEditor(
  { documentId, areas, areaData, onChange, onEditableChange, onInvalidEditable, onPreviewRefresh, previewURL, reloadKey, brickTypes, editablesVisible }, ref,
) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const frameLoadedRef = useRef(false);
  const numericFieldsRef = useRef(new Map<string, { kind: NumericDateKind; read: () => NumericDateState; hasDefault: boolean }>());
  const areaDataRef = useRef(areaData);
  const brickTypesRef = useRef(brickTypes);
  const clipboardRef = useRef<BrickInstance | null>(null);
  const closeBrickMenuRef = useRef<(() => void) | null>(null);
  const [clipboard, setClipboard] = useState<BrickInstance | null>(null);
  const [wysiwygStyles, setWysiwygStyles] = useState<WysiwygStyle[]>([]);
  const [wysiwygStylesError, setWysiwygStylesError] = useState<string | null>(null);
  const [wysiwygStylesLoaded, setWysiwygStylesLoaded] = useState(false);
  const [linkSelection, setLinkSelection] = useState<{ onPick: (url: string) => void } | null>(null);
  const [linkSelectionError, setLinkSelectionError] = useState<string | null>(null);
  const [linkEdit, setLinkEdit] = useState<LinkEditState | null>(null);
  const [imageEdit, setImageEdit] = useState<ImageEditState | null>(null);
  const [imageSelection, setImageSelection] = useState<{ onPick: (asset: Asset) => void } | null>(null);
  const [imageSelectionError, setImageSelectionError] = useState<string | null>(null);
  const imageSelectionRef = useRef<{ onPick: (asset: Asset) => void } | null>(null);
  const [pdfSelection, setPDFSelection] = useState<{ onPick: (id: number) => void } | null>(null);
  const [pdfSelectionError, setPDFSelectionError] = useState<string | null>(null);
  const pdfSelectionRef = useRef<{ onPick: (id: number) => void } | null>(null);
  const [videoSelection, setVideoSelection] = useState<{ onPick: (id: number) => void } | null>(null);
  const [videoSelectionError, setVideoSelectionError] = useState<string | null>(null);
  const videoSelectionRef = useRef<{ onPick: (id: number) => void } | null>(null);
  const [snippetSelection, setSnippetSelection] = useState<{ onPick: (id: number) => void } | null>(null);
  const [snippetSelectionError, setSnippetSelectionError] = useState<string | null>(null);
  const snippetSelectionRef = useRef<{ onPick: (id: number) => void } | null>(null);
  const [relationSelection, setRelationSelection] = useState<{ onPick: (target: RelationTarget) => void } | null>(null);
  const relationSelectionRef = useRef<{ onPick: (target: RelationTarget) => void } | null>(null);
  const [relationSelectionError, setRelationSelectionError] = useState<string | null>(null);
  const [thumbnailNames, setThumbnailNames] = useState<string[] | null>(null);
  const [thumbnailError, setThumbnailError] = useState<string | null>(null);
  const [brickSettings, setBrickSettings] = useState<{ area: string; brickID: string } | null>(null);

  areaDataRef.current = areaData;
  brickTypesRef.current = brickTypes;

  // The eye toggle (ReferenceCMS-style) outlines every editable marker in
  // the iframe editor; re-applied after each load via inject().
  const editablesVisibleRef = useRef(editablesVisible ?? false);
  editablesVisibleRef.current = editablesVisible ?? false;
  useEffect(() => {
    const doc = frameRef.current?.contentDocument;
    doc?.documentElement?.classList.toggle("tonkago-editables-visible", editablesVisible ?? false);
  }, [editablesVisible, reloadKey, previewURL]);

  useEffect(() => {
    if (!brickTypes.some((brick) => brick.settings?.some((setting) => setting.type === "thumbnail"))) return;
    let active = true;
    void apiJson<{ name: string }[]>("/thumbnails")
      .then((configs) => {
        if (active) {
          setThumbnailNames(configs.map((config) => config.name));
          setThumbnailError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) setThumbnailError(error instanceof Error ? error.message : "Thumbnail-Konfigurationen konnten nicht geladen werden.");
      });
    return () => { active = false; };
  }, [brickTypes]);

  const selectInternalLink = (onPick: (url: string) => void) => {
    setLinkSelectionError(null);
    setLinkSelection({ onPick });
  };
  const openInternalTarget = async (kind: "document" | "asset", id: number) => {
    try {
      const path = kind === "document" ? (await getDocument(id)).path : (await getAsset(id)).path;
      useTabsStore.getState().openTab({ kind, title: path.split("/").filter(Boolean).pop() ?? path, ref: id });
    } catch (error) {
      setLinkSelectionError(error instanceof Error ? error.message : t("documents.link_open_failed"));
    }
  };
  const openAssetTab = async (id: number) => {
    try {
      const asset = await getAsset(id);
      useTabsStore.getState().openTab({
        kind: "asset",
        title: asset.path || asset.filename,
        ref: id,
      });
    } catch (error) {
      void uiAlert(error instanceof Error ? error.message : t("bricks.asset_open_failed"), { title: t("bricks.asset_open_failed_title") });
    }
  };
  const locateAssetInTree = (id: number) => {
    // ReferenceCMS "show in tree": switch the sidebar to the asset tree
    // first (it may be hidden behind the document tree), then let
    // the tree expand the path and highlight the asset.
    window.dispatchEvent(new CustomEvent("tonkago:show-section", { detail: { section: "assets" } }));
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent("tonkago:locate-asset", { detail: { id } }));
    }, 60);
  };
  const chooseInternalLink = async (kind: ElementSelectorKind, id: number) => {
    const selection = linkSelection;
    if (!selection || (kind !== "document" && kind !== "asset")) return;
    try {
      if (kind === "document") {
        const document = await getDocument(id);
        if (document.type !== "page" && document.type !== "link") {
          throw new Error(t("bricks.pick_page_or_link"));
        }
      } else {
        const asset = await getAsset(id);
        if (asset.type === "folder") throw new Error(t("documents.asset_folder_link_denied"));
      }
      selection.onPick(kind === "document" ? `/_tonkago/document/${id}` : `/asset/${id}`);
      setLinkSelectionError(null);
      setLinkSelection(null);
    } catch (error) {
      setLinkSelectionError(error instanceof Error ? error.message : t("documents.link_select_failed"));
    }
  };
  const chooseImage = async (id: number) => {
    const selection = imageSelectionRef.current;
    if (!selection) return;
    try {
      const asset = await getAsset(id);
      if (imageSelectionRef.current !== selection) return;
      if (asset.type !== "image") throw new Error(t("bricks.pick_image"));
      selection.onPick(asset);
      imageSelectionRef.current = null;
      setImageSelection(null);
      setImageSelectionError(null);
    } catch (error) {
      if (imageSelectionRef.current !== selection) return;
      setImageSelectionError(error instanceof Error ? error.message : t("documents.image_select_failed"));
    }
  };
  const choosePDF = async (id: number) => {
    const selection = pdfSelectionRef.current;
    if (!selection) return;
    try {
      const asset = await getAsset(id);
      if (pdfSelectionRef.current !== selection) return;
      if (asset.type !== "document" || asset.mime_type !== "application/pdf") throw new Error(t("bricks.pick_pdf"));
      selection.onPick(id);
      pdfSelectionRef.current = null;
      setPDFSelection(null);
      setPDFSelectionError(null);
    } catch (error) {
      if (pdfSelectionRef.current !== selection) return;
      setPDFSelectionError(error instanceof Error ? error.message : t("documents.pdf_select_failed"));
    }
  };
  const chooseVideo = async (id: number) => {
    const selection = videoSelectionRef.current;
    if (!selection) return;
    try {
      const asset = await getAsset(id);
      if (videoSelectionRef.current !== selection) return;
      if (asset.type !== "video" || !asset.mime_type?.toLowerCase().startsWith("video/")) {
        throw new Error(t("bricks.pick_video"));
      }
      selection.onPick(id);
      videoSelectionRef.current = null;
      setVideoSelection(null);
      setVideoSelectionError(null);
    } catch (error) {
      if (videoSelectionRef.current !== selection) return;
      setVideoSelectionError(error instanceof Error ? error.message : t("documents.video_select_failed"));
    }
  };
  const chooseSnippet = async (id: number) => {
    const selection = snippetSelectionRef.current;
    if (!selection) return;
    try {
      const document = await getDocument(id);
      if (snippetSelectionRef.current !== selection) return;
      if (document.type !== "snippet") throw new Error(t("bricks.pick_snippet"));
      selection.onPick(id);
      snippetSelectionRef.current = null;
      setSnippetSelection(null);
      setSnippetSelectionError(null);
    } catch (error) {
      if (snippetSelectionRef.current !== selection) return;
      setSnippetSelectionError(error instanceof Error ? error.message : t("documents.snippet_select_failed"));
    }
  };
  const chooseRelation = async (kind: ElementSelectorKind, id: number) => {
    const selection = relationSelectionRef.current;
    if (!selection) return;
    try {
      const type = kind === "document" ? (await getDocument(id)).type
        : kind === "asset" ? (await getAsset(id)).type : (await getObject(id)).object.type;
      if (relationSelectionRef.current !== selection) return;
      if (type === "folder") throw new Error(t("bricks.pick_not_folder"));
      selection.onPick({ type: kind, id });
      relationSelectionRef.current = null;
      setRelationSelection(null);
      setRelationSelectionError(null);
    } catch (error) {
      if (relationSelectionRef.current === selection) {
        setRelationSelectionError(error instanceof Error ? error.message : t("documents.element_select_failed"));
      }
    }
  };

  useEffect(() => {
    let active = true;
    apiJson<WysiwygStyle[]>("/wysiwyg/styles")
      .then((styles) => {
        if (active) {
          setWysiwygStyles(styles);
          setWysiwygStylesLoaded(true);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setWysiwygStylesError(error instanceof Error ? error.message : "Formatvorlagen konnten nicht geladen werden.");
          setWysiwygStylesLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Brick field metadata comes from the loaded extension registry.
  const fieldsOf = (type: string): BrickField[] => brickTypesRef.current.find((brick) => brick.key === type)?.fields ?? [];

  const bricksOf = (area: string): BrickInstance[] => areaDataRef.current[`areas:${area}`]?.bricks ?? [];

  const write = (area: string, bricks: BrickInstance[]) => {
    const next = { ...areaDataRef.current, [`areas:${area}`]: { bricks } };
    areaDataRef.current = next;
    onChange(next);
  };

  const newBrickID = () => `b${Date.now()}${Math.floor(Math.random() * 1000)}`;

  const brickElOf = (area: string, brickID: string): HTMLElement | null =>
    frameRef.current?.contentDocument?.querySelector<HTMLElement>(
      `.tonkago-area[data-area="${area}"] > .tonkago-brick[data-brick-id="${brickID}"]`,
    ) ?? null;

  const areaElOf = (area: string): HTMLElement | null =>
    frameRef.current?.contentDocument?.querySelector<HTMLElement>(`.tonkago-area[data-area="${area}"]`) ?? null;

  // --- structural operations (state + iframe DOM, brick-id based) ---

  const renderInsertedBrick = async (area: string, instance: BrickInstance, brickEl: HTMLElement, placeholder: HTMLElement) => {
    try {
      const current = bricksOf(area).find((brick) => brick.id === instance.id);
      if (!current || !brickEl.isConnected) return;
      const snapshot = JSON.stringify(current.data);
      const result = await apiJson<{ html: string }>(`/documents/${documentId}/brick-preview`, {
        method: "POST", body: JSON.stringify({ type: current.type, data: current.data }),
      }, csrfToken ?? undefined);
      const latest = bricksOf(area).find((brick) => brick.id === instance.id);
      if (!latest || !brickEl.isConnected) return;
      if (JSON.stringify(latest.data) !== snapshot) {
        await renderInsertedBrick(area, latest, brickEl, placeholder);
        return;
      }
      const template = brickEl.ownerDocument.createElement("template");
      template.innerHTML = result.html;
      placeholder.replaceWith(template.content);
      brickEl.querySelectorAll<HTMLElement>("[data-tonkago-editable]").forEach((marker) => {
        marker.dataset.tonkagoInjected = "1";
        injectEditable(brickEl.ownerDocument, marker);
      });
    } catch (reason) {
      if (brickEl.isConnected) {
        placeholder.textContent = t("bricks.preview_failed", { error: reason instanceof Error ? reason.message : String(reason) });
        placeholder.setAttribute("role", "alert");
      }
    }
  };

  // Targeted brick refresh after a settings change: show a loader
  // over just this brick while the server re-renders it, then swap
  // its content (controls stay) and re-attach field widgets. The
  // rest of the preview (scroll, other bricks) stays untouched.
  const refreshBrick = async (area: string, brickID: string, data?: Record<string, unknown>) => {
    const brickEl = brickElOf(area, brickID);
    if (!brickEl) return;
    const brick = bricksOf(area).find((item) => item.id === brickID);
    if (!brick) return;
    const doc = brickEl.ownerDocument;
    if (getComputedStyle(brickEl).position === "static") brickEl.style.position = "relative";
    const loader = doc.createElement("div");
    loader.className = "tonkago-brick-refresh-loader";
    loader.setAttribute("role", "status");
    const spinner = doc.createElement("span");
    spinner.className = "tonkago-brick-spinner";
    spinner.setAttribute("aria-hidden", "true");
    loader.appendChild(spinner);
    brickEl.appendChild(loader);
    const snapshotData = data ?? brick.data;
    const snapshot = JSON.stringify(snapshotData);
    try {
      const result = await apiJson<{ html: string }>(`/documents/${documentId}/brick-preview`, {
        method: "POST", body: JSON.stringify({ type: brick.type, data: snapshotData }),
      }, csrfToken ?? undefined);
      const latest = bricksOf(area).find((item) => item.id === brickID);
      if (!brickEl.isConnected || !latest) return;
      if (JSON.stringify(latest.data) !== snapshot) {
        loader.remove();
        void refreshBrick(area, brickID, latest.data);
        return;
      }
      const template = doc.createElement("template");
      template.innerHTML = result.html;
      [...brickEl.children].forEach((child) => {
        if (!(child as HTMLElement).classList.contains("tonkago-brick-controls")) child.remove();
      });
      brickEl.appendChild(template.content);
      brickEl.querySelectorAll<HTMLElement>("[data-tonkago-editable]").forEach((marker) => {
        marker.dataset.tonkagoInjected = "1";
        injectEditable(brickEl.ownerDocument, marker);
      });
    } catch (reason) {
      pushErrorToast(t("bricks.preview_failed", { error: reason instanceof Error ? reason.message : String(reason) }));
    } finally {
      loader.remove();
    }
  };

  const insertBrickElement = (area: string, instance: BrickInstance, afterID?: string) => {
    const areaEl = areaElOf(area);
    if (!areaEl) return;
    const brickEl = areaEl.ownerDocument.createElement("div");
    brickEl.className = "tonkago-brick";
    brickEl.setAttribute("data-brick", instance.type);
    brickEl.setAttribute("data-brick-id", instance.id);
    const placeholder = areaEl.ownerDocument.createElement("p");
    placeholder.className = "tonkago-brick-loading";
    placeholder.textContent = "Blockvorschau wird geladen …";
    brickEl.appendChild(placeholder);
    const after = afterID ? brickElOf(area, afterID) : null;
    if (after) areaEl.insertBefore(brickEl, after.nextSibling);
    else areaEl.appendChild(brickEl);
    injectBrick(areaEl, instance);
    void renderInsertedBrick(area, instance, brickEl, placeholder);
  };

  const addBrick = (area: string, type: string, afterID?: string) => {
    const instance: BrickInstance = { id: newBrickID(), type, data: {} };
    const bricks = [...bricksOf(area)];
    const index = afterID ? bricks.findIndex((brick) => brick.id === afterID) : -1;
    bricks.splice(index < 0 ? bricks.length : index + 1, 0, instance);
    write(area, bricks);
    insertBrickElement(area, instance, afterID);
  };

  useImperativeHandle(ref, () => ({
    addBrick: (area, type) => {
      if (!frameLoadedRef.current || !wysiwygStylesLoaded || !areas.includes(area) || !areaElOf(area) || !brickTypesRef.current.some((brick) => brick.key === type)) {
        return false;
      }
      addBrick(area, type);
      return true;
    },
    validateEditables: (publish) => {
      // The not-loaded gate only protects publishing: draft autosave
      // must never be silently dropped while the preview reloads
      // (e.g. right after a crop apply bumps the preview key), or
      // the write is lost until the next edit. Empty numeric field
      // registry during reload reads as valid; publish re-checks.
      if (publish && (!frameLoadedRef.current || !wysiwygStylesLoaded)) return "Bitte warten, bis der Dokumenteditor geladen ist.";
      for (const [name, field] of numericFieldsRef.current) {
        const state = field.read();
        if (!state.valid) return t("documents.invalid_value", { name: name });
        if (publish && state.requiredMissing) return t("documents.required_missing", { name: name });
      }
      return null;
    },
    numericDefaults: () => Array.from(numericFieldsRef.current, ([name, field]) => ({
      name,
      type: field.kind,
      data: { value: field.read().value },
      hasDefault: field.hasDefault,
    })).filter((field) => field.hasDefault),
    setEditablesVisible: (visible) => {
      const doc = frameRef.current?.contentDocument;
      if (doc?.documentElement) {
        doc.documentElement.classList.toggle("tonkago-editables-visible", visible);
      }
    },
    // Targeted single-editable refresh: fetch the server preview,
    // swap in the freshly rendered marker and re-attach its editor
    // widgets. The iframe document (scroll, other editables, editor
    // state) stays untouched — no full preview reload.
    refreshEditable: async (name, brickId) => {
      const frame = frameRef.current;
      const doc = frame?.contentDocument;
      if (!frame || !doc) return;
      const scope = brickId
        ? doc.querySelector<HTMLElement>(`.tonkago-brick[data-brick-id="${CSS.escape(brickId)}"]`) ?? doc
        : doc;
      const marker = scope.querySelector<HTMLElement>(`[data-tonkago-editable="${CSS.escape(name)}"]`);
      if (!marker) return;
      try {
        const sep = previewURL.includes("?") ? "&" : "?";
        const html = await (await fetch(`${previewURL}${sep}r=${Date.now()}`, { credentials: "include" })).text();
        const parsed = new DOMParser().parseFromString(html, "text/html");
        const fresh = parsed.querySelector(`[data-tonkago-editable="${CSS.escape(name)}"]`);
        if (!fresh) return;
        const imported = doc.importNode(fresh, true) as HTMLElement;
        marker.replaceWith(imported);
        injectEditable(doc, imported);
      } catch {
        // Keep the current DOM when the targeted refresh fails; the
        // next full reload renders the persisted state anyway.
      }
    },
  }));

  const pasteBrick = (area: string) => {
    const brick = clipboardRef.current;
    if (!brick) {
      return;
    }
    const instance: BrickInstance = { ...brick, id: newBrickID() };
    write(area, [...bricksOf(area), instance]);
    clipboardRef.current = null;
    setClipboard(null);
    insertBrickElement(area, instance);
  };

  const removeBrick = (area: string, brickID: string) => {
    write(
      area,
      bricksOf(area).filter((brick) => brick.id !== brickID),
    );
    brickElOf(area, brickID)?.remove();
  };

  const moveBrick = (area: string, brickID: string, direction: -1 | 1) => {
    const bricks = [...bricksOf(area)];
    const index = bricks.findIndex((brick) => brick.id === brickID);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= bricks.length) {
      return;
    }
    const otherID = bricks[target].id;
    [bricks[index], bricks[target]] = [bricks[target], bricks[index]];
    write(area, bricks);
    const moving = brickElOf(area, brickID);
    const other = brickElOf(area, otherID);
    if (moving && other) {
      if (direction === -1) {
        other.parentNode?.insertBefore(moving, other);
      } else {
        other.parentNode?.insertBefore(moving, other.nextSibling);
      }
    }
  };

  const reorder = (area: string, fromID: string, toID: string) => {
    if (fromID === toID) {
      return;
    }
    const bricks = [...bricksOf(area)];
    const from = bricks.findIndex((brick) => brick.id === fromID);
    const to = bricks.findIndex((brick) => brick.id === toID);
    if (from < 0 || to < 0) {
      return;
    }
    const [moved] = bricks.splice(from, 1);
    bricks.splice(to, 0, moved);
    write(area, bricks);
    const moving = brickElOf(area, fromID);
    const reference = brickElOf(area, toID);
    if (moving && reference) {
      if (from < to) {
        reference.parentNode?.insertBefore(moving, reference.nextSibling);
      } else {
        reference.parentNode?.insertBefore(moving, reference);
      }
    }
  };

  const cutBrick = (area: string, brickID: string) => {
    const brick = bricksOf(area).find((candidate) => candidate.id === brickID);
    if (brick) {
      const copy: BrickInstance = { ...brick, id: newBrickID() };
      clipboardRef.current = copy;
      setClipboard(copy);
      removeBrick(area, brickID);
    }
  };

  const copyBrick = (area: string, brickID: string) => {
    const brick = bricksOf(area).find((candidate) => candidate.id === brickID);
    if (brick) {
      const copy: BrickInstance = { ...brick, id: newBrickID() };
      clipboardRef.current = copy;
      setClipboard(copy);
    }
  };

  // patchBrickData merges one patch into a brick's data and drops the
  // "Neuer Brick" placeholder as soon as content is typed.
  const patchBrickData = (area: string, brickID: string, patch: Record<string, unknown>) => {
    const brick = bricksOf(area).find((candidate) => candidate.id === brickID);
    write(
      area,
      bricksOf(area).map((candidate) =>
        candidate.id === brickID ? { ...candidate, data: { ...candidate.data, ...patch } } : candidate,
      ),
    );
    const brickEl = brickElOf(area, brickID);
    brickEl?.querySelectorAll(".tonkago-empty").forEach((el) => el.remove());
    // Server-rendered field types (layout selects, checkboxes, asset
    // lists) change the brick template output beyond the local widget
    // state — re-render just this brick from the server preview.
    const needsRefresh = brick !== undefined && Object.keys(patch).some((key) => {
      const fieldType = fieldsOf(brick.type).find((field) => field.name === key)?.type;
      return fieldType === "select" || fieldType === "checkbox" || fieldType === "asset" || fieldType === "assetlist";
    });
    if (needsRefresh && brick) {
      void refreshBrick(area, brickID, { ...brick.data, ...patch });
    }
  };

  // patchEditable routes one editable change to its store: markers
  // inside a brick patch that brick's data, markers outside patch the
  // document flat editables.
  const patchEditable = (marker: HTMLElement, name: string, kind: string, patch: Record<string, unknown>) => {
    const brickEl = marker.closest(".tonkago-brick[data-brick-id]") as HTMLElement | null;
    if (!brickEl) {
      onEditableChange(name, kind, patch);
      return;
    }
    const area = brickEl.closest(".tonkago-area")?.getAttribute("data-area") ?? "";
    const brickID = brickEl.dataset.brickId ?? "";
    if (marker.dataset.tonkagoBrickStorage === "object") {
      const current = bricksOf(area).find((candidate) => candidate.id === brickID)?.data[name];
      const existing = current && typeof current === "object" && !Array.isArray(current) ? current : {};
      patchBrickData(area, brickID, { [name]: kind === "image" || kind === "link" ? patch : { ...existing, ...patch } });
      return;
    }
    if (kind === "image") {
      if (name === "asset_id") {
        patchBrickData(area, brickID, patch);
      } else {
        const { asset_id: assetID, ...other } = patch;
        patchBrickData(area, brickID, { ...other, [name]: assetID });
      }
      return;
    }
    if (kind === "link") {
      patchBrickData(area, brickID, patch);
      return;
    }
    const brick = bricksOf(area).find((candidate) => candidate.id === brickID);
    const fieldType = brick && fieldsOf(brick.type).find((field) => field.name === name)?.type;
    let value: unknown = patch.text ?? "";
    if (kind.startsWith("core/") || kind === "link") {
      value = patch;
    }
    if (fieldType === "assetlist" && typeof value === "string") {
      value = value.split(",").map((part) => part.trim()).filter(Boolean);
    }
    patchBrickData(area, brickID, { [name]: value });
  };

  // --- injection ---
  // injectBrick attaches controls and field inputs to one brick element.
  const injectBrick = (areaEl: HTMLElement, brick: BrickInstance) => {
    const doc = areaEl.ownerDocument;
    const area = areaEl.getAttribute("data-area") ?? "";
    const brickEl = areaEl.querySelector<HTMLElement>(`:scope > .tonkago-brick[data-brick-id="${brick.id}"]`);
    if (!brickEl) {
      return;
    }

    brickEl.dataset.tonkagoInjected = "1";
    brickEl.draggable = true;
    brickEl.addEventListener("dragstart", (event) => {
      event.dataTransfer?.setData("text/tonkago-brick-id", brick.id);
    });
    brickEl.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    brickEl.addEventListener("dragleave", () => {
      brickEl.style.outline = "";
    });
    brickEl.addEventListener("drop", (event) => {
      event.preventDefault();
      brickEl.style.outline = "";
      const newType = event.dataTransfer?.getData("text/tonkago-brick-type");
      if (newType && brickTypesRef.current.some((type) => type.key === newType)) {
        event.stopPropagation();
        areaEl.style.outline = "";
        addBrick(area, newType, brick.id);
        return;
      }
      // Asset drops are handled by the editable markers inside the
      // brick (injectEditable); the brick element only reorders bricks.
      const fromID = event.dataTransfer?.getData("text/tonkago-brick-id");
      if (fromID) {
        reorder(area, fromID, brick.id);
      }
    });

    const controls = doc.createElement("div");
    controls.className = "tonkago-brick-controls";
    controls.setAttribute("role", "toolbar");
    controls.setAttribute("aria-label", `Block ${brick.type}`);
    const handle = doc.createElement("span");
    handle.className = "tonkago-brick-name";
    handle.append(editorIcon(doc, "drag"), doc.createTextNode(brickTypesRef.current.find((type) => type.key === brick.type)?.label || brick.type));
    controls.appendChild(handle);
    const button = (icon: string, title: string, handler: (element: HTMLButtonElement) => void) => {
      const element = doc.createElement("button");
      element.appendChild(editorIcon(doc, icon));
      element.type = "button";
      element.title = title;
      element.setAttribute("aria-label", title);
      element.addEventListener("click", () => handler(element));
      controls.appendChild(element);
    };
    button("add", "Block danach hinzufügen", (element) => showBrickMenu(areaEl, element, brick.id));
    if (areaEl.dataset.tonkagoScheduledBlock === "true") {
      button("◷", "Block-Zeitplan bearbeiten", () => {
        const existing = brickEl.querySelector(".tonkago-brick-schedule");
        if (existing) {
          existing.remove();
          return;
        }
        const panel = doc.createElement("div");
        panel.className = "tonkago-brick-schedule";
        panel.setAttribute("role", "group");
        panel.setAttribute("aria-label", "Block-Zeitplan");
        const from = doc.createElement("input");
        from.type = "datetime-local";
        from.value = localDateTimeValue(brick.visible_from);
        from.setAttribute("aria-label", "Sichtbar ab");
        const until = doc.createElement("input");
        until.type = "datetime-local";
        until.value = localDateTimeValue(brick.visible_until);
        until.setAttribute("aria-label", "Sichtbar bis");
        const error = doc.createElement("small");
        error.setAttribute("role", "alert");
        const apply = doc.createElement("button");
        apply.type = "button";
        apply.textContent = "Übernehmen";
        apply.addEventListener("click", () => {
          const result = scheduledBlockInterval(from.value, until.value);
          if ("error" in result) {
            error.textContent = t(result.error);
            return;
          }
          write(area, bricksOf(area).map((item) => item.id === brick.id
            ? { ...item, ...result.interval }
            : item));
          panel.remove();
        });
        panel.append(from, until, apply, error);
        brickEl.appendChild(panel);
      });
    }
    if (brickTypesRef.current.find((type) => type.key === brick.type)?.settings?.length) {
      button("settings", "Block-Einstellungen", () => setBrickSettings({ area, brickID: brick.id }));
    }
    button("move-up", "Block nach oben", () => moveBrick(area, brick.id, -1));
    button("move-down", "Block nach unten", () => moveBrick(area, brick.id, 1));
    button("cut", "Block ausschneiden", () => cutBrick(area, brick.id));
    button("copy", "Block kopieren", () => copyBrick(area, brick.id));
    button("close", "Block entfernen", () => removeBrick(area, brick.id));
    brickEl.insertBefore(controls, brickEl.firstChild);
  };

  const showBrickMenu = (areaEl: HTMLElement, anchor: HTMLButtonElement, afterID?: string) => {
    const doc = areaEl.ownerDocument;
    const existing = areaEl.querySelector(".tonkago-brick-menu");
    if (existing) {
      closeBrickMenuRef.current?.();
      return;
    }
    closeBrickMenuRef.current?.();
    const menu = doc.createElement("div");
    menu.className = "tonkago-brick-menu";
    areaEl.style.position = "relative";
    const rect = anchor.getBoundingClientRect();
    const hostRect = areaEl.getBoundingClientRect();
    menu.style.left = `${rect.left - hostRect.left}px`;
    menu.style.top = `${rect.bottom - hostRect.top + 4}px`;
    const dismiss = (event: Event) => {
      if (!menu.contains(event.target as Node) && event.target !== anchor) close();
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const close = () => {
      menu.remove();
      doc.removeEventListener("click", dismiss, true);
      doc.removeEventListener("keydown", escape);
      closeBrickMenuRef.current = null;
    };
    closeBrickMenuRef.current = close;
    for (const brickType of brickTypesRef.current) {
      const item = doc.createElement("button");
      item.type = "button";
      const label = doc.createElement("strong");
      label.textContent = brickType.label || brickType.key;
      item.appendChild(label);
      if (brickType.description) {
        const description = doc.createElement("small");
        description.textContent = brickType.description;
        item.appendChild(description);
      }
      item.addEventListener("click", () => {
        close();
        addBrick(areaEl.getAttribute("data-area") ?? "", brickType.key, afterID);
      });
      menu.appendChild(item);
    }
    areaEl.appendChild(menu);
    doc.addEventListener("click", dismiss, true);
    doc.addEventListener("keydown", escape);
  };

  // annotateEditableOutline marks how the eye toggle should frame
  // this editable: the marker itself when the widget replaces its
  // content (inline/text), otherwise its first widget child. The
  // label chip is anchored to the marker (position:relative) so it
  // always sits at the editable's top-left corner.
  const annotateEditableOutline = (doc: Document, marker: HTMLElement, name: string) => {
    if (marker.querySelector(":scope > .tonkago-editable-label")) {
      return;
    }
    if (getComputedStyle(marker).position === "static") {
      marker.style.position = "relative";
    }
    const label = doc.createElement("span");
    label.className = "tonkago-editable-label";
    label.textContent = name;
    marker.appendChild(label);
    const widget = marker.querySelector<HTMLElement>(
      ":scope > input, :scope > textarea, :scope > select, :scope > .tonkago-inline-text, :scope > figure, :scope > img",
    );
    if (!widget) {
      marker.classList.add("tonkago-editable-self");
    }
  };

  // injectEditable attaches an input (or drop target) to one template
  // placed editable marker.
  const injectEditable = (doc: Document, marker: HTMLElement) => {
    const name = marker.getAttribute("data-tonkago-editable") ?? "";
    const kind = marker.getAttribute("data-tonkago-type") ?? "input";
    const value = marker.getAttribute("data-tonkago-value") ?? "";
    const placeholder = marker.getAttribute("data-tonkago-placeholder") ?? name;
    annotateEditableOutline(doc, marker, name);

    if (kind === "core/renderlet") {
      marker.title = `Renderlet: ${name}`;
      marker.dataset.tonkagoRenderlet = "true";
      marker.style.position = "relative";
      marker.style.display = "block";
      const zone = createMediaZone(doc, "widgets", "Element hier ablegen");
      const status = doc.createElement("span");
      status.style.cssText = "display:block;margin-top:6px;font-size:12px;color:#6b7280;";
      let elementID = value;
      const showRenderlet = (id: string, label: string) => {
        elementID = id;
        marker.setAttribute("data-tonkago-value", id);
        const empty = !id;
        zone.hidden = !empty;
        status.hidden = empty;
        status.textContent = label;
      };
      showRenderlet(elementID, elementID ? `Element #${elementID}` : "");
      const renderletKind = (types: readonly string[]): "document" | "object" | null =>
        types.includes("text/tonkago-document") ? "document"
          : types.includes("text/tonkago-object") ? "object" : null;
      marker.addEventListener("dragover", (event) => {
        if (!renderletKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : [])) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        marker.style.outline = "2px dashed #b86828";
        marker.style.outlineOffset = "3px";
      });
      marker.addEventListener("dragleave", () => {
        marker.style.outline = "";
        marker.style.outlineOffset = "";
      });
      marker.addEventListener("drop", (event) => {
        event.preventDefault();
        marker.style.outline = "";
        marker.style.outlineOffset = "";
        const droppedKind = renderletKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : []);
        if (!droppedKind || !event.dataTransfer) return;
        const id = Number(event.dataTransfer.getData(`text/tonkago-${droppedKind}`));
        if (!Number.isSafeInteger(id) || id < 1) return;
        void (async () => {
          try {
            if (droppedKind === "document") {
              const document = await getDocument(id);
              if (document.type === "folder") throw new Error(t("bricks.pick_not_folder"));
              showRenderlet(String(document.id), `${document.type} ${document.path}`);
              patchEditable(marker, name, kind, { document_id: String(document.id) });
            } else {
              const detail = await getObject(id);
              if (detail.object.type === "folder") throw new Error(t("bricks.pick_not_folder"));
              showRenderlet(String(detail.object.id), `Objekt ${detail.object.path}`);
              patchEditable(marker, name, kind, { object_id: String(detail.object.id) });
            }
          } catch (error) {
            void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("documents.renderlet_drop_failed") });
          }
        })();
      });
      marker.replaceChildren(zone, status);
      return;
    }

    if (kind === "core/block") {
      let ids: string[];
      try {
        ids = parseBlockItemIDs(marker.getAttribute("data-tonkago-data") ?? '{"items":[]}');
      } catch {
        marker.title = "Ungültige Block-Einträge";
        marker.dataset.tonkagoInvalid = "true";
        return;
      }
      const update = (next: string[]) => {
        ids = next;
        marker.setAttribute("data-tonkago-data", JSON.stringify({ items: next }));
        patchEditable(marker, name, kind, { items: next });
      };
      const controls = doc.createElement("span");
      controls.style.cssText = "display:inline-flex;gap:4px;align-items:center;margin:4px;padding:4px;border:1px dashed #888;";
      const add = doc.createElement("button");
      add.type = "button";
      add.textContent = "Block hinzufügen";
      add.disabled = ids.length >= 50;
      add.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (ids.length >= 50) return;
        let id = newBrickID();
        while (ids.includes(id)) id = newBrickID();
        update([...ids, id]);
        add.disabled = ids.length >= 50;
      });
      controls.appendChild(add);
      marker.appendChild(controls);

      doc.querySelectorAll<HTMLElement>("[data-tonkago-block-item]").forEach((itemMarker) => {
        if (itemMarker.getAttribute("data-tonkago-block-parent") !== name) return;
        const id = itemMarker.getAttribute("data-tonkago-block-item") ?? "";
        const itemControls = doc.createElement("span");
        itemControls.style.cssText = "display:inline-flex;gap:3px;align-items:center;margin:3px;padding:3px;background:#fff;border:1px solid #888;";
        const label = doc.createElement("span");
        label.textContent = "Block";
        itemControls.appendChild(label);
        const makeItemButton = (text: string, action: () => void) => {
          const button = doc.createElement("button");
          button.type = "button";
          button.textContent = text;
          button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            action();
          });
          itemControls.appendChild(button);
        };
        makeItemButton("↑", () => update(moveBlockItem(ids, id, -1)));
        makeItemButton("↓", () => update(moveBlockItem(ids, id, 1)));
        makeItemButton("Entfernen", () => {
          update(ids.filter((itemID) => itemID !== id));
          add.disabled = ids.length >= 50;
        });
        itemMarker.appendChild(itemControls);
      });
      return;
    }

    if (kind === "image") {
      let imageData: Record<string, unknown> = {};
      try {
        imageData = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "{}") as Record<string, unknown>;
      } catch {
        imageData = {};
      }
      let menuOpen = false;
      const menuBtn = editorMenuButton(doc, { title: "Bildoptionen", icon: "more_vert" });
      marker.style.position = "relative";
      marker.style.display = "block";
      const dropdownMenu = doc.createElement("div");
      dropdownMenu.className = "tonkago-media-menu";
      let emptyPlaceholder = marker.querySelector<HTMLElement>(".tonkago-image-placeholder") ?? doc.createElement("div");
      if (!emptyPlaceholder.isConnected || !emptyPlaceholder.classList.contains("tonkago-media-dropzone")) {
        const fresh = createMediaZone(doc, "add_photo_alternate", "Hochladen, hinzufügen oder Bild direkt hier ablegen", "Bild hier ablegen");
        if (emptyPlaceholder.isConnected) emptyPlaceholder.replaceWith(fresh);
        emptyPlaceholder = fresh;
      }
      const closeMenu = () => {
        dropdownMenu.dataset.open = "false";
        menuOpen = false;
      };
      const addMenuItem = (label: string, icon: string, action: () => void) => {
        const item = doc.createElement("button");
        item.type = "button";
        item.append(editorIcon(doc, icon), doc.createTextNode(label));
        item.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          action();
          closeMenu();
        });
        dropdownMenu.appendChild(item);
      };
      const updateImage = (asset: Asset | null) => {
        const assetID = asset ? String(asset.id) : "";
        const changedAsset = String(imageData.asset_id ?? "") !== assetID;
        imageData = {
          ...imageData,
          asset_id: assetID,
          ...(changedAsset ? { crop: null, hotspots: [], marker: [] } : {}),
        };
        marker.setAttribute("data-tonkago-value", assetID);
        marker.setAttribute("data-tonkago-data", JSON.stringify(imageData));
        const languages = (marker.dataset.tonkagoLanguages ?? doc.documentElement.lang)
          .split(",")
          .flatMap((language) => [language.toLowerCase(), language.toLowerCase().split("-")[0]]);
        marker.dataset.tonkagoAssetAlt = asset ? assetAltText(asset.metadata, languages) : "";
        marker.dataset.tonkagoAssetTitle = asset ? assetTitleText(asset.metadata) : "";
        const imageURL = asset
          ? `/admin/api/v1/assets/${encodeURIComponent(assetID)}/${marker.dataset.tonkagoThumbnail ? `thumb/${encodeURIComponent(marker.dataset.tonkagoThumbnail)}` : "content"}`
          : "";
        let figure = marker.querySelector<HTMLElement>("figure");
        marker.querySelectorAll(".tonkago-empty").forEach((element) => element.remove());
        if (!asset) {
          figure?.remove();
          figure = null;
          marker.insertBefore(emptyPlaceholder, altInput);
        } else {
          emptyPlaceholder.remove();
          if (!figure) {
            figure = doc.createElement("figure");
            figure.className = "tonkago-editable-image";
            marker.insertBefore(figure, altInput);
          }
          let image = figure.querySelector<HTMLImageElement>("img");
          if (!image) {
            image = doc.createElement("img");
            image.style.maxWidth = "100%";
            const picture = figure.querySelector("picture");
            (picture ?? figure).appendChild(image);
          }
          if (!figure.querySelector("figcaption") && typeof imageData.caption === "string" && imageData.caption) {
            const caption = doc.createElement("figcaption");
            caption.textContent = imageData.caption;
            figure.appendChild(caption);
          }
          image.src = imageURL;
          image.alt = String(imageData.alt || marker.dataset.tonkagoAssetAlt || "");
          image.title = marker.dataset.tonkagoAssetTitle ?? "";
          const sources = figure.querySelectorAll<HTMLSourceElement>("picture source");
          sources.forEach((source, index) => {
            const variant = `${imageURL}?variant=${index}`;
            source.srcset = `${variant}&density=1 1x, ${variant}&density=2 2x`;
          });
          if (image.hasAttribute("srcset")) {
            image.srcset = `${imageURL}?density=1 1x, ${imageURL}?density=2 2x`;
          }
        }
        if (figure) {
          figure.style.position = "relative";
          figure.append(menuBtn, dropdownMenu);
        } else {
          marker.append(menuBtn, dropdownMenu);
        }
        renderImageMenu();
        patchEditable(marker, name, "image", imageData);
      };
      const applyImageData = (patch: Record<string, unknown>) => {
        imageData = { ...imageData, ...patch };
        marker.setAttribute("data-tonkago-data", JSON.stringify(imageData));
        patchEditable(marker, name, "image", imageData);
        // Crop/hotspot/marker changes only show in the server-rendered
        // preview (like ReferenceCMS regenerating the editable): refresh
        // just this editable once the draft write has landed.
        if ("crop" in patch || "hotspots" in patch || "marker" in patch) {
          onPreviewRefresh?.(name, marker.closest<HTMLElement>(".tonkago-brick")?.dataset.brickId);
        }
      };
      const openImageEdit = (mode: "crop" | "hotspots") => {
        const assetID = Number(imageData.asset_id ?? marker.getAttribute("data-tonkago-value"));
        if (!Number.isSafeInteger(assetID) || assetID < 1) return;
        setImageEdit({
          assetId: assetID,
          mode,
          data: { ...imageData },
          apply: applyImageData,
        });
      };
      const uploadInput = doc.createElement("input");
      uploadInput.type = "file";
      uploadInput.accept = "image/*";
      uploadInput.style.display = "none";
      uploadInput.addEventListener("change", () => {
        const file = uploadInput.files?.[0];
        uploadInput.value = "";
        if (!file) return;
        if (file.type && !file.type.startsWith("image/")) {
          void uiAlert(t("bricks.pick_image_file"), { title: t("bricks.invalid_file_type") });
          return;
        }
        void (async () => {
          const files = [file.name];
          window.dispatchEvent(new CustomEvent("tonkago:upload-start", { detail: { files } }));
          try {
            const configuredFolderID = marker.dataset.tonkagoUploadFolderId ?? "";
            let parentID: number;
            if (configuredFolderID) {
              const parsedID = Number(configuredFolderID);
              if (!Number.isSafeInteger(parsedID) || parsedID < 1) throw new Error(t("bricks.upload_folder_invalid"));
              const folder = await getAsset(parsedID);
              if (folder.type !== "folder") throw new Error(t("bricks.upload_target_not_folder"));
              parentID = folder.id;
            } else {
              const configuredPath = marker.dataset.tonkagoUploadPath || "uploads";
              parentID = (await ensureAssetFolderPath(csrfToken ?? "", configuredPath)).id;
            }
            const uploaded = await uploadAsset(csrfToken ?? "", parentID, file);
            updateImage(uploaded);
            window.dispatchEvent(new CustomEvent("tonkago:upload-progress", {
              detail: { file: file.name, index: 0, total: 1, status: "done" },
            }));
          } catch (error) {
            const message = error instanceof Error ? error.message : "Bild konnte nicht hochgeladen werden.";
            window.dispatchEvent(new CustomEvent("tonkago:upload-progress", {
              detail: { file: file.name, index: 0, total: 1, status: "error", message },
            }));
            void uiAlert(message, { title: t("bricks.image_upload_failed") });
          } finally {
            window.dispatchEvent(new CustomEvent("tonkago:upload-finished"));
          }
        })();
      });
      marker.appendChild(uploadInput);
      const renderImageMenu = () => {
        dropdownMenu.replaceChildren();
        addMenuItem("Suchen", "search", () => {
          setImageSelectionError(null);
          const selection = { onPick: updateImage };
          imageSelectionRef.current = selection;
          setImageSelection(selection);
        });
        const currentAssetID = Number(imageData.asset_id ?? marker.getAttribute("data-tonkago-value"));
        if (Number.isSafeInteger(currentAssetID) && currentAssetID > 0) {
          addMenuItem("Zuschneiden", "crop", () => openImageEdit("crop"));
          addMenuItem("Marker und Hotspots", "marker", () => openImageEdit("hotspots"));
          addMenuItem("Öffnen", "open", () => { void openAssetTab(currentAssetID); });
          addMenuItem("Im Baum", "tree", () => locateAssetInTree(currentAssetID));
        }
        addMenuItem("Hochladen", "upload", () => uploadInput.click());
        addMenuItem("Leer", "delete", () => updateImage(null));
      };
      renderImageMenu();
      emptyPlaceholder.addEventListener("click", () => {
        setImageSelectionError(null);
        const selection = { onPick: updateImage };
        imageSelectionRef.current = selection;
        setImageSelection(selection);
      });
      menuBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        menuOpen = !menuOpen;
        dropdownMenu.dataset.open = menuOpen ? "true" : "false";
      });
      const closeOnOutside = (event: Event) => {
        // Own menu clicks run their action first (item handler);
        // the capture phase must not swallow them.
        if (!menuOpen || dropdownMenu.contains(event.target as Node) || event.target === menuBtn) return;
        closeMenu();
      };
      doc.addEventListener("click", closeOnOutside, true);
      marker.addEventListener("dragover", (event) => {
        event.preventDefault();
        if (isImageDrag(event)) {
          if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
          marker.style.outline = "2px dashed #b86828";
        }
      });
      marker.addEventListener("dragleave", () => {
        marker.style.outline = "";
      });
      marker.addEventListener("drop", (event) => {
        event.preventDefault();
        marker.style.outline = "";
        const assetID = event.dataTransfer?.getData("text/tonkago-asset");
        const id = assetID ? Number(assetID) : 0;
        if (!Number.isSafeInteger(id) || id < 1 || !isImageDrag(event)) {
          return;
        }
        void getAsset(id).then((asset) => {
          if (asset.type !== "image") throw new Error(t("bricks.pick_image"));
          updateImage(asset);
        }).catch((error: unknown) => {
          void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("bricks.image_pick_failed") });
        });
      });
      const altInput = doc.createElement("input");
      altInput.type = "text";
      altInput.value = typeof imageData.alt === "string" ? imageData.alt : "";
      altInput.placeholder = "Alternativtext eingeben";
      altInput.className = "tonkago-media-alt";
      altInput.addEventListener("input", () => {
        imageData = { ...imageData, alt: altInput.value };
        const image = marker.querySelector<HTMLImageElement>("figure img");
        if (image) image.alt = altInput.value || marker.dataset.tonkagoAssetAlt || "";
        patchEditable(marker, name, "image", imageData);
      });
      marker.appendChild(altInput);
      const figure = marker.querySelector<HTMLElement>("figure");
      if (figure) {
        figure.style.position = "relative";
        // Editmode media comes from the rights-checked admin routes
        //, not the public thumb URLs: draft or
        // unpublished references would 404 publicly. Responsive
        // sources are dropped in the editor; the admin thumbnail
        // is enough here.
        const initialAssetID = marker.getAttribute("data-tonkago-value") ?? "";
        const initialImg = figure.querySelector<HTMLImageElement>("img");
        if (initialImg && initialAssetID) {
          const thumb = marker.dataset.tonkagoThumbnail;
          initialImg.src = `/admin/api/v1/assets/${encodeURIComponent(initialAssetID)}/${thumb ? `thumb/${encodeURIComponent(thumb)}` : "content"}`;
          figure.querySelectorAll("picture source").forEach((source) => source.remove());
        }
        figure.append(menuBtn, dropdownMenu);
      } else {
        marker.append(menuBtn, dropdownMenu);
      }
      return;
    }

    if (kind === "core/checkbox") {
      const checkbox = marker.tagName === "INPUT"
        ? (marker as HTMLInputElement)
        : marker.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (checkbox) {
        checkbox.addEventListener("change", () => patchEditable(marker, name, kind, { checked: checkbox.checked }));
        return;
      }
    }

    if (kind === "core/pdf") {
      marker.style.position = "relative";
      marker.style.display = "block";
      const zone = createMediaZone(doc, "upload_file", "Dokument-Asset hier ablegen");
      const status = doc.createElement("span");
      status.style.cssText = "display:block;margin-top:6px;font-size:12px;color:#6b7280;";
      const menuBtn = editorMenuButton(doc, { title: "PDF-Optionen", icon: "more_vert" });
      const menu = doc.createElement("div");
      menu.className = "tonkago-media-menu";
      const choose = doc.createElement("button");
      choose.type = "button";
      choose.append(editorIcon(doc, "search"), doc.createTextNode("Suche"));
      choose.setAttribute("aria-label", "PDF auswählen");
      const clear = doc.createElement("button");
      clear.type = "button";
      clear.append(editorIcon(doc, "delete"), doc.createTextNode("Leeren"));
      clear.setAttribute("aria-label", "PDF entfernen");
      menu.append(choose, clear);
      const preview = doc.createElement("object");
      preview.type = "application/pdf";
      preview.setAttribute("aria-label", t("documents.pdf_preview_aria", { name: name }));
      preview.style.cssText = "width:100%;height:400px;border:1px solid #d8d3c8;border-radius:4px;margin-top:6px;";
      const show = (assetID: string) => {
        marker.setAttribute("data-tonkago-value", assetID);
        const empty = !assetID;
        zone.hidden = !empty;
        status.hidden = empty;
        status.textContent = assetID ? `PDF #${assetID}` : "Kein PDF ausgewählt";
        clear.disabled = empty;
        preview.hidden = empty;
        if (assetID) preview.data = `/admin/api/v1/assets/${encodeURIComponent(assetID)}/content`;
        else preview.removeAttribute("data");
      };
      show(value);
      const openPDFSelector = () => {
        setPDFSelectionError(null);
        const selection = { onPick: (id: number) => {
          const assetID = String(id);
          show(assetID);
          patchEditable(marker, name, kind, { asset_id: assetID });
        } };
        pdfSelectionRef.current = selection;
        setPDFSelection(selection);
      };
      zone.addEventListener("click", openPDFSelector);
      marker.addEventListener("dragover", (event) => {
        if (!event.dataTransfer?.types.includes("text/tonkago-asset")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        marker.style.outline = "2px dashed #b86828";
      });
      marker.addEventListener("dragleave", () => {
        marker.style.outline = "";
      });
      marker.addEventListener("drop", (event) => {
        event.preventDefault();
        marker.style.outline = "";
        const id = Number(event.dataTransfer?.getData("text/tonkago-asset"));
        if (!Number.isSafeInteger(id) || id < 1) return;
        void getAsset(id).then((asset) => {
          if (asset.type !== "document" || asset.mime_type !== "application/pdf") throw new Error(t("bricks.pick_pdf"));
          show(String(id));
          patchEditable(marker, name, kind, { asset_id: String(id) });
        }).catch((error: unknown) => {
          void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("documents.pdf_drop_failed") });
        });
      });
      choose.addEventListener("click", () => {
        menu.dataset.open = "false";
        openPDFSelector();
      });
      clear.addEventListener("click", () => {
        menu.dataset.open = "false";
        show("");
        patchEditable(marker, name, kind, { asset_id: "" });
      });
      menuBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        menu.dataset.open = menu.dataset.open === "true" ? "false" : "true";
      });
      // The server template already rendered its own <object> for
      // the filled state; the editor preview below replaces it
      // (otherwise the PDF shows twice).
      marker.querySelectorAll("object").forEach((element) => element.remove());
      marker.append(zone, status, menuBtn, menu, preview);
      return;
    }

    if (kind === "core/embed") {
      attachEmbedEditable(marker, (current, onOk) => {
        void uiPrompt("YouTube-, Vimeo- oder Dailymotion-URL", current, { title: "Video-URL" }).then((url) => {
          if (url !== null) onOk(url);
        });
      }, (data) => patchEditable(marker, name, kind, { url: data.url }));
      return;
    }

    if (kind === "core/video") {
      attachVideoEditable(marker, (select) => {
        setVideoSelectionError(null);
        const selection = { onPick: (id: number) => select(String(id)) };
        videoSelectionRef.current = selection;
        setVideoSelection(selection);
      }, (data) => patchEditable(marker, name, kind, { asset_id: data.asset_id }));
      return;
    }

    if (kind === "core/snippet") {
      marker.style.position = "relative";
      marker.style.display = "block";
      const zone = createMediaZone(doc, "widgets", "Snippet hier ablegen");
      const status = doc.createElement("span");
      status.style.cssText = "display:block;margin-top:6px;font-size:12px;color:#6b7280;";
      const menuBtn = editorMenuButton(doc, { title: "Snippet-Optionen", icon: "more_vert" });
      menuBtn.setAttribute("aria-label", "Snippet-Optionen");
      const menu = doc.createElement("div");
      menu.className = "tonkago-media-menu";
      const choose = doc.createElement("button");
      choose.type = "button";
      choose.append(editorIcon(doc, "search"), doc.createTextNode("Suche"));
      choose.setAttribute("aria-label", "Snippet auswählen");
      const clear = doc.createElement("button");
      clear.type = "button";
      clear.append(editorIcon(doc, "delete"), doc.createTextNode("Leeren"));
      clear.setAttribute("aria-label", "Snippet entfernen");
      menu.append(choose, clear);
      let documentID = value;
      const show = (id: string) => {
        documentID = id;
        marker.setAttribute("data-tonkago-value", id);
        const empty = !id;
        zone.hidden = !empty;
        status.hidden = empty;
        status.textContent = id ? `Snippet #${id}` : "Kein Snippet ausgewählt";
        clear.disabled = empty;
      };
      show(documentID);
      const openSnippetSelector = () => {
        setSnippetSelectionError(null);
        const selection = { onPick: (id: number) => {
          const targetID = String(id);
          show(targetID);
          patchEditable(marker, name, kind, { document_id: targetID });
        } };
        snippetSelectionRef.current = selection;
        setSnippetSelection(selection);
      };
      zone.addEventListener("click", openSnippetSelector);
      // Drag a snippet document from the document tree onto the zone
      // (ReferenceCMS-style): same validation as the picker (only snippet
      // documents), stored as document_id like the selection.
      const snippetDragOver = (event: DragEvent) => {
        if (!event.dataTransfer?.types.includes("text/tonkago-document")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        marker.style.outline = "2px dashed #b86828";
        marker.style.outlineOffset = "3px";
      };
      marker.addEventListener("dragover", snippetDragOver);
      marker.addEventListener("dragleave", () => {
        marker.style.outline = "";
        marker.style.outlineOffset = "";
      });
      marker.addEventListener("drop", (event) => {
        event.preventDefault();
        marker.style.outline = "";
        marker.style.outlineOffset = "";
        if (!event.dataTransfer?.types.includes("text/tonkago-document")) return;
        const id = Number(event.dataTransfer.getData("text/tonkago-document"));
        if (!Number.isSafeInteger(id) || id < 1) return;
        void getDocument(id).then((document) => {
          if (document.type !== "snippet") throw new Error(t("bricks.pick_snippet"));
          show(String(id));
          patchEditable(marker, name, kind, { document_id: String(id) });
        }).catch((error: unknown) => {
          void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("documents.snippet_drop_failed") });
        });
      });
      choose.addEventListener("click", () => {
        menu.dataset.open = "false";
        openSnippetSelector();
      });
      clear.addEventListener("click", () => {
        menu.dataset.open = "false";
        show("");
        patchEditable(marker, name, kind, { document_id: "" });
      });
      menuBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        menu.dataset.open = menu.dataset.open === "true" ? "false" : "true";
      });
      // Drop the server-rendered "Snippet #id" text node: the status
      // line below shows the same information (no duplication).
      [...marker.childNodes].forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) node.remove();
      });
      marker.append(zone, status, menuBtn, menu);
      return;
    }

    if (kind === "core/relation" || kind === "core/relations") {
      attachRelationEditable(marker, kind, (onPick) => {
        setRelationSelectionError(null);
        const selection = { onPick };
        relationSelectionRef.current = selection;
        setRelationSelection(selection);
      }, (data) => patchEditable(marker, name, kind, data));
      return;
    }

    if (kind === "core/numeric" || kind === "core/date") {
      const widget = attachNumericDateEditable(marker, kind, (state) => {
        if (state.valid) patchEditable(marker, name, kind, { value: state.value });
        else onInvalidEditable?.(name);
      });
      numericFieldsRef.current.set(name, {
        kind,
        read: widget.read,
        hasDefault: marker.getAttribute("data-tonkago-default-applied") === "true",
      });
      return;
    }

    if (kind === "core/multiselect") {
      const select = marker.tagName === "SELECT"
        ? (marker as HTMLSelectElement)
        : marker.querySelector<HTMLSelectElement>("select");
      if (select) {
        try {
          attachMultiselectEditable(select, (values) => patchEditable(marker, name, kind, { values }));
        } catch {
          onInvalidEditable?.(name);
        }
        return;
      }
    }

    if (kind === "core/table") {
      attachEditableTable(marker, (data) => patchEditable(marker, name, kind, data), () =>
        uiConfirm(t("documents.confirm_row_col_delete"), { danger: true }),
      );
      return;
    }

    if (kind === "select") {
      // The marker itself renders as a native select (or wraps one);
      // changes patch the stored value directly.
      const select =
        marker.tagName === "SELECT"
          ? (marker as HTMLSelectElement)
          : marker.querySelector<HTMLSelectElement>("select");
      select?.addEventListener("change", () => {
        marker.setAttribute("data-tonkago-value", select.value);
        patchEditable(marker, name, "select", { text: select.value });
      });
      return;
    }

    if (kind === "link") {
      // The rendered anchor stays as the visual; two icon buttons
      // follow it: open the internal target and edit the link.
      const controls = doc.createElement("span");
      controls.className = "tonkago-link-controls";
      const iconButton = (title: string, iconText: string, onClick: () => void) => {
        const button = doc.createElement("button");
        button.type = "button";
        button.title = title;
        button.setAttribute("aria-label", title);
        button.appendChild(editorIcon(doc, iconText));
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          onClick();
        });
        controls.appendChild(button);
        return button;
      };
      const openTarget = iconButton("Internes Ziel öffnen",
        "folder-open", () => {
          const internal = parseInternalTarget(marker.getAttribute("data-tonkago-target") ?? "");
          if (internal) void openInternalTarget(internal.kind, internal.id);
        });
      iconButton("Link bearbeiten", "pencil", () => {
        let current: unknown = null;
        try {
          current = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "null");
        } catch {
          current = null;
        }
        const values = readLinkValues(current);
        values.label = marker.getAttribute("data-tonkago-value") ?? values.label;
        values.target = marker.getAttribute("data-tonkago-target") ?? values.target;
        setLinkEdit({
          values,
          apply: (next) => {
            marker.setAttribute("data-tonkago-value", next.label);
            marker.setAttribute("data-tonkago-target", next.target);
            marker.setAttribute("data-tonkago-data", JSON.stringify(next));
            let anchor = marker.querySelector("a");
            if (!anchor) {
              marker.querySelector(".tonkago-link-empty")?.remove();
              anchor = doc.createElement("a");
              marker.insertBefore(anchor, controls);
            }
            anchor.textContent = next.label || next.target;
            const query = next.parameters.replace(/^[?]/, "");
            const hash = next.anchor.replace(/^#/, "");
            anchor.setAttribute("href", next.target + (query ? `?${query}` : "") + (hash ? `#${hash}` : ""));
            const optional: [string, string][] = [
              ["target", next.window], ["title", next.title], ["accesskey", next.accesskey],
              ["rel", next.rel], ["tabindex", next.tabindex],
            ];
            for (const [attribute, value] of optional) {
              if (value) anchor.setAttribute(attribute, value);
              else anchor.removeAttribute(attribute);
            }
            syncControls();
            patchEditable(marker, name, "link", { ...next });
          },
        });
      });
      const syncControls = () => {
        openTarget.style.display = parseInternalTarget(marker.getAttribute("data-tonkago-target") ?? "") ? "" : "none";
        if (!marker.querySelector("a") && !marker.querySelector(".tonkago-link-empty")) {
          const empty = doc.createElement("span");
          empty.className = "tonkago-link-empty";
          empty.textContent = placeholder || "Link";
          marker.insertBefore(empty, controls);
        }
      };
      marker.addEventListener("click", (event) => {
        if ((event.target as Element).closest("a")) event.preventDefault();
      });
      // Drag an internal element (document/asset) from a tree onto the
      // link, like the ReferenceInput drop fields: the target is filled
      // with the same internal URL the picker writes, validated the
      // same way. External https:// targets stay typed in the modal.
      const dropKind = (types: readonly string[]): "document" | "asset" | null =>
        types.includes("text/tonkago-document") ? "document"
          : types.includes("text/tonkago-asset") ? "asset" : null;
      const applyDroppedTarget = (target: string) => {
        let current: unknown = null;
        try {
          current = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "null");
        } catch {
          current = null;
        }
        const next = readLinkValues(current);
        next.label = marker.getAttribute("data-tonkago-value") ?? next.label;
        next.target = target;
        marker.setAttribute("data-tonkago-target", target);
        marker.setAttribute("data-tonkago-data", JSON.stringify(next));
        let anchor = marker.querySelector("a");
        if (!anchor) {
          marker.querySelector(".tonkago-link-empty")?.remove();
          anchor = doc.createElement("a");
          marker.insertBefore(anchor, controls);
        }
        if (!next.label) {
          anchor.textContent = target;
          marker.setAttribute("data-tonkago-value", target);
        }
        const query = next.parameters.replace(/^[?]/, "");
        const hash = next.anchor.replace(/^#/, "");
        anchor.setAttribute("href", target + (query ? `?${query}` : "") + (hash ? `#${hash}` : ""));
        syncControls();
        patchEditable(marker, name, "link", { ...next, label: marker.getAttribute("data-tonkago-value") ?? next.label, target });
      };
      marker.addEventListener("dragover", (event) => {
        if (!dropKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : [])) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        marker.style.outline = "2px dashed #b86828";
        marker.style.outlineOffset = "3px";
      });
      marker.addEventListener("dragleave", () => {
        marker.style.outline = "";
        marker.style.outlineOffset = "";
      });
      marker.addEventListener("drop", (event) => {
        event.preventDefault();
        marker.style.outline = "";
        marker.style.outlineOffset = "";
        const droppedKind = dropKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : []);
        if (!droppedKind || !event.dataTransfer) return;
        const id = Number(event.dataTransfer.getData(`text/tonkago-${droppedKind}`));
        if (!Number.isSafeInteger(id) || id < 1) return;
        void (async () => {
          try {
            if (droppedKind === "document") {
              const document = await getDocument(id);
              if (document.type !== "page" && document.type !== "link") throw new Error(t("bricks.pick_page_or_link"));
              applyDroppedTarget(`/_tonkago/document/${id}`);
            } else {
              const asset = await getAsset(id);
              if (asset.type === "folder") throw new Error(t("documents.asset_folder_link_denied"));
              applyDroppedTarget(`/asset/${id}`);
            }
          } catch (error) {
            void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("documents.link_drop_failed") });
          }
        })();
      });
      marker.appendChild(controls);
      syncControls();
      return;
    }

    // Rich text editor for wysiwyg markers (editor-style editing in
    // the real page), input for one-line, textarea for plain multiline.
    // Custom editable types (disk-loaded bundles) declare their widget
    // as data-tonkago-editor-kind; unknown kinds fall back to input.
    if (kind === "wysiwyg") {
      let toolbar: string[] | undefined;
      try {
        const attribute = marker.getAttribute("data-tonkago-toolbar");
        const brick = marker.closest<HTMLElement>(".tonkago-brick");
        const brickType = brick?.dataset.brickType ?? brick?.dataset.brick;
        const configured: unknown = attribute !== null
          ? JSON.parse(attribute)
          : brickType ? fieldsOf(brickType).find((field) => field.name === name)?.toolbar : undefined;
        if (configured !== undefined) toolbar = parseWysiwygToolbar(configured);
      } catch (error) {
        const message = doc.createElement("div");
        message.setAttribute("role", "alert");
        message.textContent = `WYSIWYG „${name}“: ${error instanceof Error ? error.message : "Ungültige Toolbar-Konfiguration."}`;
        marker.insertAdjacentElement("afterend", message);
        return;
      }
      const editor = marker.matches(".tonkago-editable-wysiwyg")
        ? marker
        : marker.querySelector<HTMLElement>(".tonkago-editable-wysiwyg") ?? marker;
      buildWysiwygEditor(doc, editor, value, (html) => {
        marker.setAttribute("data-tonkago-value", html);
        patchEditable(marker, name, kind, { text: html });
      }, placeholder, "80px", wysiwygStyles, selectInternalLink, { inline: true, toolbar });
      return;
    }

    if (kind === "input" || kind === "textarea") {
      attachInlineEditable(marker, kind, value, placeholder, (text) => patchEditable(marker, name, kind, { text }));
      return;
    }

    const declaredKind = marker.getAttribute("data-tonkago-editor-kind") ?? "";
    const isMultiline = kind === "textarea" || (!isBuiltInEditableKind(kind) && declaredKind === "textarea");
    let widget: HTMLInputElement | HTMLTextAreaElement;
    if (isMultiline) {
      const textarea = doc.createElement("textarea");
      textarea.value = value;
      textarea.rows = 3;
      widget = textarea;
    } else {
      const input = doc.createElement("input");
      input.value = value;
      widget = input;
    }
    widget.placeholder = placeholder;
    widget.setAttribute("data-tonkago-field", name);
    widget.style.cssText = "display:block;width:100%;margin-top:4px;font-size:13px;";
    widget.addEventListener("input", () => {
      marker.setAttribute("data-tonkago-value", widget.value);
      patchEditable(marker, name, kind, { text: widget.value });
    });
    marker.parentNode?.insertBefore(widget, marker.nextSibling);
  };

  // inject decorates the rendered areas: one "+" toolbar with a brick
  // popup menu per area, controls on every brick element, and inputs
  // on every template placed editable marker. Safe to call repeatedly.
  const inject = () => {
    const doc = frameRef.current?.contentDocument;
    if (!doc) {
      return;
    }
    doc.documentElement.classList.toggle("tonkago-editables-visible", editablesVisibleRef.current);
    if (!doc.getElementById("tonkago-brick-editor-style")) {
      const style = doc.createElement("style");
      style.id = "tonkago-brick-editor-style";
      style.textContent = `
        @font-face {
          font-family: "TonkaGo Link Icons";
          font-style: normal;
          font-weight: 200;
          font-display: block;
          src: url("${iconFontURL}") format("woff2");
        }
        .tonkago-editor-icon {
          font-family: "TonkaGo Link Icons"; font-size: 19px; font-weight: 200; font-style: normal;
          line-height: 1; letter-spacing: normal; text-transform: none; white-space: nowrap;
          font-feature-settings: "liga"; font-variation-settings: "FILL" 0, "wght" 200, "GRAD" 0, "opsz" 24;
          display: inline-block; vertical-align: middle;
        }
        .tonkago-brick-controls, .tonkago-toolbar {
          display: inline-flex; align-items: center; gap: 2px; margin: 0 0 6px;
          padding: 3px 5px; border-radius: 5px; background: #202124; color: #fff;
          box-shadow: 0 3px 12px rgb(0 0 0 / 22%); font: 12px/1.3 system-ui, sans-serif;
        }
        .tonkago-brick-controls button, .tonkago-toolbar button {
          min-width: 27px; height: 27px; padding: 0 5px; border: 0; border-radius: 3px;
          color: #fff; background: transparent; cursor: pointer; font: inherit;
        }
        .tonkago-brick-controls button:hover, .tonkago-toolbar button:hover,
        .tonkago-brick-controls button:focus-visible, .tonkago-toolbar button:focus-visible { background: #4a4b4d; }
        .tonkago-toolbar button:disabled { opacity: .4; cursor: default; }
        .tonkago-brick-name { display: inline-flex; align-items: center; gap: 2px; padding: 0 7px 0 2px; border-right: 1px solid #555; }
        .tonkago-brick-schedule {
          display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 0;
          padding: 8px; border: 1px solid #bbb; border-radius: 5px; background: #fff;
          color: #222; font: 12px/1.4 system-ui, sans-serif;
        }
        .tonkago-brick-schedule input { padding: 4px; border: 1px solid #aaa; border-radius: 3px; }
        .tonkago-brick-schedule small { flex-basis: 100%; color: #9b1c1c; }
        .tonkago-brick-menu {
          position: absolute; z-index: 50; min-width: 180px; max-height: 280px; overflow: auto;
          padding: 4px; border: 1px solid #ddd; border-radius: 5px; background: white;
          box-shadow: 0 8px 24px rgb(0 0 0 / 20%); color: #222; font: 12px/1.4 system-ui, sans-serif;
        }
        .tonkago-brick-menu button {
          display: block; width: 100%; padding: 6px 9px; border: 0; border-radius: 3px;
          background: transparent; color: inherit; text-align: left; cursor: pointer; font: inherit;
        }
        .tonkago-brick-menu button:hover, .tonkago-brick-menu button:focus-visible { background: #f0ece8; }
        .tonkago-brick-menu small { display: block; color: #666; }
        .tonkago-link-controls { display: inline-flex; gap: 6px; margin-left: 8px; vertical-align: middle; }
        .tonkago-link-controls button {
          display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px;
          padding: 0; border: 1px solid currentColor; border-radius: 6px; background: transparent; color: inherit;
          cursor: pointer;
        }
        .tonkago-link-controls button:hover, .tonkago-link-controls button:focus-visible { outline: 1px solid currentColor; }
        .tonkago-link-empty { opacity: .6; font-style: italic; }
        /* ReferenceCMS-style inline text: the value stands in the page
           typography with no box at rest; a thin dashed frame only
           appears on hover/focus so the field stays discoverable. */
        .tonkago-inline-text {
          box-sizing: border-box; max-width: 100%; padding: 0; border: 0;
          outline: 1px dashed transparent; outline-offset: 2px;
          color: inherit; background: transparent; font: inherit; letter-spacing: inherit;
        }
        .tonkago-inline-text:hover { outline-color: #9aa3ab; }
        .tonkago-inline-text:focus { outline: 1px solid #b86828; outline-offset: 2px; }
        textarea.tonkago-inline-text { display: block; width: 100%; min-height: 1lh; resize: none; overflow: hidden; }
        .tonkago-inline-measure { position: absolute; visibility: hidden; white-space: pre; font: inherit; letter-spacing: inherit; }
        /* Eye toggle: with the class on <html> every editable is
           outlined and labelled (ReferenceCMS eye). Without it, fields
           stay quiet and only react on hover/focus. */
        html.tonkago-editables-visible [data-tonkago-editable] > :not(.tonkago-brick-controls):not(.tonkago-toolbar):not(.tonkago-link-controls):not(.tonkago-inline-measure):not(.tonkago-editable-label):not(.tonkago-media-menu-btn):not(.tonkago-editor-icon-btn):not(.tonkago-media-menu) {
          outline: 1px dashed #9aa3ab !important; outline-offset: 2px;
        }
        html.tonkago-editables-visible [data-tonkago-editable]:hover > :not(.tonkago-brick-controls):not(.tonkago-toolbar):not(.tonkago-link-controls):not(.tonkago-inline-measure):not(.tonkago-editable-label):not(.tonkago-media-menu-btn):not(.tonkago-editor-icon-btn):not(.tonkago-media-menu),
        html.tonkago-editables-visible [data-tonkago-editable]:focus-within > :not(.tonkago-brick-controls):not(.tonkago-toolbar):not(.tonkago-link-controls):not(.tonkago-inline-measure):not(.tonkago-editable-label):not(.tonkago-media-menu-btn):not(.tonkago-editor-icon-btn):not(.tonkago-media-menu) {
          outline-color: #b86828 !important;
        }
        html.tonkago-editables-visible [data-tonkago-editable].tonkago-editable-self {
          outline: 1px dashed #9aa3ab !important; outline-offset: 2px;
        }
        html.tonkago-editables-visible [data-tonkago-editable].tonkago-editable-self:hover,
        html.tonkago-editables-visible [data-tonkago-editable].tonkago-editable-self:focus-within {
          outline-color: #b86828 !important;
        }
        html.tonkago-editables-visible .tonkago-brick {
          outline: 1px dashed #9aa3ab !important; outline-offset: 1px;
        }
        html.tonkago-editables-visible .tonkago-brick:hover,
        html.tonkago-editables-visible .tonkago-brick:focus-within {
          outline-color: #b86828 !important;
        }
        html.tonkago-editables-visible .tonkago-editable-label { opacity: 1; }
        .tonkago-editable-label {
          position: absolute; left: 0; top: -1.15em; z-index: 40;
          padding: 1px 5px; border-radius: 3px;
          background: #6b7280; color: #fff;
          font: 10px/1.4 system-ui, sans-serif; white-space: nowrap;
          pointer-events: none; opacity: 0; transition: opacity .12s ease;
        }
        [data-tonkago-editable]:hover > .tonkago-editable-label,
        [data-tonkago-editable]:focus-within > .tonkago-editable-label { opacity: 1; }
        /* ReferenceCMS media drop zones: pale panel, dashed frame, icon
           over one centred line of text, ••• menu top-right. */
        [hidden] { display: none !important; }
        .tonkago-media-dropzone {
          box-sizing: border-box; display: flex; flex-direction: column;
          align-items: center; justify-content: center; gap: 6px;
          width: 100%; min-height: 118px; padding: 20px 16px;
          border: 1px dashed #b9c0c7; border-radius: 4px;
          background: #f5f5f4; color: #6b7280; text-align: center;
          font: 13px/1.4 system-ui, sans-serif; cursor: pointer;
        }
        .tonkago-media-dropzone:hover { border-color: #9aa3ab; background: #efefee; }
        .tonkago-media-dropzone .tonkago-media-icon {
          font-family: "TonkaGo Link Icons"; font-size: 26px; line-height: 1;
          font-feature-settings: "liga"; font-variation-settings: "FILL" 0, "wght" 200, "GRAD" 0, "opsz" 24;
        }
        .tonkago-editor-icon-btn, .tonkago-media-menu-btn {
          position: absolute; top: 6px; right: 6px; z-index: 30;
          display: inline-flex; align-items: center; justify-content: center;
          width: 32px; height: 32px; padding: 0;
          border: 1px solid var(--tonkago-color-primary, #b86828); border-radius: 6px;
          background: #fff; color: var(--tonkago-color-primary, #b86828); cursor: pointer;
          box-shadow: 0 1px 4px rgb(0 0 0 / 12%);
          font-family: "TonkaGo Link Icons"; font-size: 19px; font-weight: 200; line-height: 1;
        }
        .tonkago-editor-icon-btn:hover, .tonkago-media-menu-btn:hover,
        .tonkago-editor-icon-btn:focus-visible, .tonkago-media-menu-btn:focus-visible { background: #f8f0e7; }
        .tonkago-media-menu {
          position: absolute; top: 44px; right: 6px; z-index: 40;
          display: none; min-width: 172px; padding: 5px;
          border: 1px solid #e5e0d8; border-radius: 8px; background: #fff;
          box-shadow: 0 10px 28px rgb(0 0 0 / 16%); color: #222;
          font: 13px/1.4 system-ui, sans-serif; text-align: left;
        }
        .tonkago-media-menu[data-open="true"] { display: block; }
        .tonkago-media-menu button {
          display: flex; align-items: center; gap: 9px; width: 100%;
          padding: 8px 10px; border: 0; border-radius: 5px;
          background: transparent; color: inherit; text-align: left;
          cursor: pointer; font: inherit;
        }
        .tonkago-media-menu button:hover, .tonkago-media-menu button:focus-visible { background: #f5f0e8; }
        .tonkago-media-menu button:disabled { opacity: .45; cursor: default; }
        .tonkago-media-filled, .tonkago-editable-image { position: relative; margin: 0; }
        .tonkago-brick-refresh-loader {
          position: absolute; inset: 0; z-index: 60;
          display: flex; align-items: center; justify-content: center;
          background: rgba(255,255,255,.55); border-radius: 4px;
        }
        .tonkago-brick-spinner {
          width: 26px; height: 26px; border-radius: 50%;
          border: 3px solid #d8d3c8; border-top-color: #b86828;
          animation: tonkago-brick-spin .8s linear infinite;
        }
        @keyframes tonkago-brick-spin { to { transform: rotate(360deg); } }
        .tonkago-media-alt {
          display: block; width: 100%; margin-top: 6px; padding: 5px 2px;
          border: 0; border-bottom: 1px solid #d8d3c8; box-sizing: border-box;
          background: transparent; color: #6b7280;
          font: 12px/1.4 system-ui, sans-serif;
        }
        .tonkago-media-alt:focus { outline: 1px solid #b86828; outline-offset: 1px; color: #222; }
        .tonkago-relation-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
        .tonkago-relation-chip {
          display: flex; align-items: center; gap: 8px;
          padding: 6px 10px; border: 1px solid #d8d3c8; border-radius: 6px;
          background: #fff; color: #222; font: 13px/1.4 system-ui, sans-serif;
        }
        .tonkago-relation-chip .tonkago-editor-icon { color: #b86828; font-size: 18px; flex: 0 0 auto; }
        .tonkago-relation-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tonkago-relation-btn {
          display: inline-flex; align-items: center; justify-content: center;
          width: 28px; height: 28px; padding: 0; flex: 0 0 auto;
          border: 1px solid #e5e0d8; border-radius: 5px; background: #fff;
          color: #6b7280; cursor: pointer;
          font-family: "TonkaGo Link Icons"; font-size: 17px; font-weight: 200; line-height: 1;
        }
        .tonkago-relation-btn:hover:not(:disabled) { border-color: #b86828; color: #b86828; background: #f8f0e7; }
        .tonkago-relation-btn:disabled { opacity: .4; cursor: default; }
        .tonkago-relation-add {
          display: flex; align-items: center; justify-content: center; gap: 8px;
          width: 100%; padding: 10px 12px; box-sizing: border-box;
          border: 1px dashed #b9c0c7; border-radius: 4px; background: #f5f5f4;
          color: #6b7280; font: 13px/1.4 system-ui, sans-serif; cursor: pointer;
        }
        .tonkago-relation-add:hover { border-color: #9aa3ab; background: #efefee; color: #222; }
        .tonkago-relation-add .tonkago-editor-icon { font-size: 18px; }
        .tonkago-relation-drag { outline: 2px dashed #b86828; outline-offset: 3px; }
        .tonkago-relation-chip[draggable="true"] { cursor: grab; }
        .tonkago-relation-dragging { opacity: .5; }
        .tonkago-relation-drop-before { box-shadow: inset 0 2px 0 #b86828; }
      `;
      doc.head.appendChild(style);
    }
    doc.querySelectorAll<HTMLElement>(".tonkago-area").forEach((areaEl) => {
      const area = areaEl.getAttribute("data-area") ?? "";
      if (!areas.includes(area)) {
        return;
      }
      if (areaEl.dataset.tonkagoPaletteInjected !== "1") {
        areaEl.dataset.tonkagoPaletteInjected = "1";
        areaEl.addEventListener("dragover", (event) => {
          if (event.dataTransfer?.types.includes("text/tonkago-brick-type")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            areaEl.style.outline = "2px dashed #b86828";
          }
        });
        areaEl.addEventListener("dragleave", () => {
          areaEl.style.outline = "";
        });
        areaEl.addEventListener("drop", (event) => {
          areaEl.style.outline = "";
          const type = event.dataTransfer?.getData("text/tonkago-brick-type");
          if (type && brickTypesRef.current.some((brick) => brick.key === type)) {
            event.preventDefault();
            addBrick(area, type);
          }
        });
      }
      if (!areaEl.querySelector(":scope > .tonkago-toolbar")) {
        const toolbar = doc.createElement("div");
        toolbar.className = "tonkago-toolbar";
        const plus = doc.createElement("button");
        plus.append(editorIcon(doc, "add"), doc.createTextNode(" Block"));
        plus.type = "button";
        plus.setAttribute("aria-label", "Block hinzufügen");
        plus.addEventListener("click", () => showBrickMenu(areaEl, plus));
        toolbar.appendChild(plus);
        const paste = doc.createElement("button");
        paste.type = "button";
        paste.textContent = "Einfügen";
        paste.dataset.tonkagoPaste = "1";
        paste.disabled = !clipboardRef.current;
        paste.addEventListener("click", () => pasteBrick(area));
        toolbar.appendChild(paste);
        areaEl.insertBefore(toolbar, areaEl.firstChild);
      }
      // Decorate brick elements that have no id yet (server-rendered
      // ones), matching them to the state by position.
      const bricks = bricksOf(area);
      const brickEls = Array.from(areaEl.querySelectorAll<HTMLElement>(":scope > .tonkago-brick"));
      brickEls.forEach((brickEl, index) => {
        let brick = bricks.find((candidate) => candidate.id === brickEl.dataset.brickId);
        if (!brick) {
          brick = bricks[index];
          if (!brick) {
            return;
          }
          brickEl.setAttribute("data-brick-id", brick.id);
        }
        if (brickEl.dataset.tonkagoInjected === "1") {
          return;
        }
        brickEl.dataset.tonkagoInjected = "1";
        try {
          injectBrick(areaEl, brick);
        } catch {
          // One broken brick must not stop areas or flat editables.
        }
      });
    });

    // Template placed editables: attach widgets to every marker.
    doc.querySelectorAll<HTMLElement>("[data-tonkago-editable]").forEach((marker) => {
      if (marker.dataset.tonkagoInjected === "1") {
        return;
      }
      marker.dataset.tonkagoInjected = "1";
      try {
        injectEditable(doc, marker);
      } catch {
        // One broken editable must not stop the remaining markers.
        onInvalidEditable?.(marker.getAttribute("data-tonkago-editable") ?? "");
      }
    });
  };

  useEffect(() => {
    frameRef.current?.contentDocument?.querySelectorAll<HTMLButtonElement>("[data-tonkago-paste]").forEach((button) => {
      button.disabled = clipboard === null;
    });
  }, [clipboard]);

  useEffect(() => {
    frameLoadedRef.current = false;
    closeBrickMenuRef.current?.();
    setBrickSettings(null);
    imageSelectionRef.current = null;
    setImageSelection(null);
    setImageSelectionError(null);
    setImageEdit(null);
    pdfSelectionRef.current = null;
    videoSelectionRef.current = null;
    snippetSelectionRef.current = null;
    setPDFSelection(null);
    setPDFSelectionError(null);
  }, [previewURL, reloadKey]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) {
      return;
    }
    const onLoad = () => {
      frameLoadedRef.current = true;
      numericFieldsRef.current.clear();
      if (wysiwygStylesLoaded) {
        inject();
      }
    };
    frame.addEventListener("load", onLoad);
    if (frameLoadedRef.current && wysiwygStylesLoaded) {
      inject();
    }
    return () => frame.removeEventListener("load", onLoad);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewURL, reloadKey, wysiwygStylesLoaded, wysiwygStyles, areas, brickTypes]);

  const settingsBrick = brickSettings && bricksOf(brickSettings.area).find((brick) => brick.id === brickSettings.brickID);
  const settingsType = settingsBrick && brickTypes.find((type) => type.key === settingsBrick.type);

  return (
    <div className="iframe-editor">
      {wysiwygStylesError && (
        <div className="wysiwyg-style-error" role="alert">
          {t("wysiwyg.styles_load_failed")} {wysiwygStylesError}
        </div>
      )}
      {linkSelectionError && <p role="alert">{linkSelectionError}</p>}
      {thumbnailError && <p role="alert">{t("thumbnails.load_failed")} {thumbnailError}</p>}
      {clipboard && (
        <div className="clipboard-hint">
          {t("bricks.clipboard_hint", { type: clipboard.type })}
        </div>
      )}
      <iframe
        ref={frameRef}
        src={`${previewURL}${previewURL.includes("?") ? "&" : "?"}r=${reloadKey}`}
        title={t("layout.edit_title")}
        className="layout-frame"
      />
      {linkEdit && (
        <LinkEditModal
          values={linkEdit.values}
          onSelectInternal={selectInternalLink}
          onClose={() => setLinkEdit(null)}
          onApply={(next) => { linkEdit.apply(next); setLinkEdit(null); }}
        />
      )}
      {imageEdit && (
        <ImageEditableModal
          key={`${imageEdit.assetId}:${imageEdit.mode}`}
          assetId={imageEdit.assetId}
          mode={imageEdit.mode}
          data={imageEdit.data}
          onSelectInternal={selectInternalLink}
          onClose={() => setImageEdit(null)}
          onApply={(patch) => {
            imageEdit.apply(patch);
            setImageEdit(null);
          }}
        />
      )}
      <ElementSelector
        open={linkSelection !== null}
        kinds={["document", "asset"]}
        filters={{ types: { document: ["page", "link"], asset: ["image", "document", "video", "audio", "other"] } }}
        title={t("link.pick_target")}
        selectionError={linkSelectionError}
        closeOnPick={false}
        onClose={() => setLinkSelection(null)}
        onPick={(kind, id) => { void chooseInternalLink(kind, id); }}
      />
      <ElementSelector
        open={imageSelection !== null}
        kinds={["asset"]}
        filters={{ types: { asset: ["image"] } }}
        title={t("selector.pick_image")}
        selectionError={imageSelectionError}
        closeOnPick={false}
        onClose={() => {
          imageSelectionRef.current = null;
          setImageSelection(null);
          setImageSelectionError(null);
        }}
        onPick={(_kind, id) => { void chooseImage(id); }}
      />
      <ElementSelector
        open={pdfSelection !== null}
        kinds={["asset"]}
        filters={{ types: { asset: ["document"] } }}
        title={t("selector.pick_pdf")}
        selectionError={pdfSelectionError}
        closeOnPick={false}
        onClose={() => {
          pdfSelectionRef.current = null;
          setPDFSelection(null);
          setPDFSelectionError(null);
        }}
        onPick={(_kind, id) => { void choosePDF(id); }}
      />
      <ElementSelector
        open={videoSelection !== null}
        kinds={["asset"]}
        filters={{ types: { asset: ["video"] } }}
        title={t("selector.pick_video")}
        selectionError={videoSelectionError}
        closeOnPick={false}
        onClose={() => {
          videoSelectionRef.current = null;
          setVideoSelection(null);
          setVideoSelectionError(null);
        }}
        onPick={(_kind, id) => { void chooseVideo(id); }}
      />
      <ElementSelector
        open={snippetSelection !== null}
        kinds={["document"]}
        filters={{ types: { document: ["snippet"] } }}
        title={t("selector.pick_snippet")}
        selectionError={snippetSelectionError}
        closeOnPick={false}
        onClose={() => {
          snippetSelectionRef.current = null;
          setSnippetSelection(null);
          setSnippetSelectionError(null);
        }}
        onPick={(_kind, id) => { void chooseSnippet(id); }}
      />
      <ElementSelector
        open={relationSelection !== null}
        filters={{ types: { document: ["page", "snippet", "link", "email"], asset: ["image", "document", "video", "audio", "other"], object: ["object"] } }}
        title={t("selector.pick_element")}
        selectionError={relationSelectionError}
        closeOnPick={false}
        onClose={() => {
          relationSelectionRef.current = null;
          setRelationSelection(null);
          setRelationSelectionError(null);
        }}
        onPick={(kind, id) => { void chooseRelation(kind, id); }}
      />
      {brickSettings && settingsBrick && settingsType && (
        <BrickSettingsModal
          key={`${brickSettings.area}:${brickSettings.brickID}`}
          label={settingsType.label || settingsType.key}
          settings={settingsType.settings ?? []}
          data={settingsBrick.data}
          thumbnailNames={thumbnailNames}
          thumbnailError={thumbnailError}
          onClose={() => setBrickSettings(null)}
          onApply={(values) => {
            const nextData = { ...settingsBrick.data, ...values };
            write(brickSettings.area, bricksOf(brickSettings.area).map((brick) =>
              brick.id === brickSettings.brickID ? { ...brick, data: nextData } : brick,
            ));
            setBrickSettings(null);
            void refreshBrick(brickSettings.area, brickSettings.brickID, nextData);
          }}
        />
      )}
    </div>
  );
});
