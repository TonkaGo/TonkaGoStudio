import { bindBrickDrop } from "./brickDrop";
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
import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import { getObject } from "../../../api/endpoints";
import type { WysiwygStyle } from "../../../api/documents";
import { ElementSelector, type ElementSelectorKind } from "../../ui/ElementSelector";
import { BrickSettingsModal } from "./BrickSettingsModal";
import toolbarURL from "./editorToolbar.css?url&no-inline";
import { attachFixedSnippet, toolbarButton, editorIcon, iconFontURL } from "./editorChrome";
import type {
  AreaRule,
  BrickField,
  BrickInstance,
  BrickTypeView,
  ImageEditState,
  IframeLayoutEditorHandle,
  LinkEditState,
} from "./iframeLayoutTypes";
import { withFixedBrick } from "./fixedBrick";
import { LinkEditModal } from "./LinkEditModal";
import { ImageEditableModal } from "./ImageEditableModal";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";

import type { EditableContext } from "./editableContext";
import { attachImageEditable } from "./editableImage";
import { attachLinkEditable } from "./editableLink";
import { attachPDFEditable } from "./editablePDF";
import { attachRenderletEditable } from "./editableRenderlet";
import { attachSnippetEditable } from "./editableSnippet";
import { ElementSelectionDialog, useElementSelection } from "./elementSelection";
import { attachInlineEditable } from "./inlineEditable";
import { attachMultiselectEditable } from "./editableMultiselect";
import { attachEditableTable } from "./editableTable";
import { attachNumericDateEditable, type NumericDateKind, type NumericDateState } from "./editableNumericDate";
import { attachRelationEditable, type RelationTarget } from "./editableRelation";
import { attachVideoEditable } from "./editableVideo";
import { attachEmbedEditable } from "./editableEmbed";
import { attachBlockEditor, parseBlockItemIDs } from "./editableBlock";
import { localDateTimeValue, scheduledBlockInterval } from "./scheduledBlock";
import { uiAlert, uiConfirm, uiPrompt } from "../../ui/dialogs";
import { pushErrorToast } from "../../ui/toastStore";

import { buildWysiwygEditor, parseWysiwygToolbar } from "../../wysiwyg";
import { editorScrollbarCSS, followStudioScrollbar } from "./editorScrollbar";
import { resolveDroppedLink } from "./linkDrop";
import { refValue } from "../../linkRefs";
import { isBuiltInEditableKind } from "./iframeEditableHelpers";
import { locateInTree } from "../../tree/locate";

interface Props {
  documentId: number;
  areas: string[];
  areaData: Record<string, { bricks: BrickInstance[] }>;
  onChange: (areaData: Record<string, { bricks: BrickInstance[] }>) => void;
  onEditableChange: (name: string, type: string, patch: Record<string, unknown>, removed?: string[]) => void;
  onInvalidEditable?: (name: string) => void;
  onPreviewRefresh?: (name: string, brickId?: string) => void;
  previewURL: string;
  reloadKey: number;
  brickTypes: BrickTypeView[];
  editablesVisible?: boolean;
  /** Reports the template rules of the areas after each frame load. */
  onAreaRules?: (rules: Record<string, AreaRule>) => void;
  // E-mail documents: WYSIWYG button for {{ name }} placeholders.
  emailPlaceholders?: boolean;
}

export type { AreaRule, BrickField, BrickTypeView, IframeLayoutEditorHandle } from "./iframeLayoutTypes";

export const IframeLayoutEditor = forwardRef<IframeLayoutEditorHandle, Props>(function IframeLayoutEditor(
  { documentId, areas, areaData, onChange, onEditableChange, onInvalidEditable, onPreviewRefresh, previewURL, reloadKey, brickTypes, editablesVisible, onAreaRules, emailPlaceholders }, ref,
) {
  const openTab = useOpenTab();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const frameLoadedRef = useRef(false);
  const onAreaRulesRef = useRef(onAreaRules);
  onAreaRulesRef.current = onAreaRules;
  const emailPlaceholdersRef = useRef(emailPlaceholders === true);
  emailPlaceholdersRef.current = emailPlaceholders === true;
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
  const [thumbnailNames, setThumbnailNames] = useState<string[] | null>(null);
  const [thumbnailError, setThumbnailError] = useState<string | null>(null);
  const [brickSettings, setBrickSettings] = useState<{ area: string; brickID: string } | null>(null);

  areaDataRef.current = areaData;
  brickTypesRef.current = brickTypes;

 // The eye toggle (editor-style) outlines every editable marker in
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
        if (active) setThumbnailError(error instanceof Error ? error.message : t("editor.thumbnails_failed"));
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
      openTab({ kind, title: path.split("/").filter(Boolean).pop() ?? path, ref: id });
    } catch (error) {
      setLinkSelectionError(error instanceof Error ? error.message : t("documents.link_open_failed"));
    }
  };
  const openAssetTab = async (id: number) => {
    try {
      const asset = await getAsset(id);
      openTab({
        kind: "asset",
        title: asset.path || asset.filename,
        ref: id,
      });
    } catch (error) {
      void uiAlert(error instanceof Error ? error.message : t("bricks.asset_open_failed"), { title: t("bricks.asset_open_failed_title") });
    }
  };
  const chooseInternalLink = async (kind: ElementSelectorKind, id: number) => {
    const selection = linkSelection;
    if (!selection || (kind !== "document" && kind !== "asset")) return;
    try {
      if (kind === "document") {
        const document = await getDocument(id);
        if (document.type !== "document" && document.type !== "link") {
          throw new Error(t("bricks.pick_page_or_link"));
        }
      } else {
        const asset = await getAsset(id);
        if (asset.type === "folder") throw new Error(t("documents.asset_folder_link_denied"));
      }
      selection.onPick(refValue(kind, id));
      setLinkSelectionError(null);
      setLinkSelection(null);
    } catch (error) {
      setLinkSelectionError(error instanceof Error ? error.message : t("documents.link_select_failed"));
    }
  };
  const imageSelection = useElementSelection(async (_kind, id) => {
    const asset = await getAsset(id);
    if (asset.type !== "image") throw new Error(t("bricks.pick_image"));
    return asset;
  }, () => t("documents.image_select_failed"));
  const pdfSelection = useElementSelection(async (_kind, id) => {
    const asset = await getAsset(id);
    if (asset.type !== "document" || asset.mime_type !== "application/pdf") throw new Error(t("bricks.pick_pdf"));
    return id;
  }, () => t("documents.pdf_select_failed"));
  const videoSelection = useElementSelection(async (_kind, id) => {
    const asset = await getAsset(id);
    if (asset.type !== "video" || !asset.mime_type?.toLowerCase().startsWith("video/")) throw new Error(t("bricks.pick_video"));
    return id;
  }, () => t("documents.video_select_failed"));
  const snippetSelection = useElementSelection(async (_kind, id) => {
    if ((await getDocument(id)).type !== "snippet") throw new Error(t("bricks.pick_snippet"));
    return id;
  }, () => t("documents.snippet_select_failed"));
  const relationSelection = useElementSelection<RelationTarget>(async (kind, id) => {
    const type = kind === "document" ? (await getDocument(id)).type
      : kind === "asset" ? (await getAsset(id)).type : (await getObject(id)).object.type;
    if (type === "folder") throw new Error(t("bricks.pick_not_folder"));
    return { type: kind, id };
  }, () => t("documents.element_select_failed"));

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
          setWysiwygStylesError(error instanceof Error ? error.message : t("editor.styles_failed"));
          setWysiwygStylesLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Brick field metadata comes from the loaded extension registry.
  const fieldsOf = (type: string): BrickField[] => brickTypesRef.current.find((brick) => brick.key === type)?.fields ?? [];

  // The fixed bricks of the template. One that was never edited joins the
  // stored bricks with its first change, so opening a page changes nothing.
  const fixedBricksRef = useRef(new Map<string, BrickInstance>());
  const bricksOf = (area: string): BrickInstance[] =>
    withFixedBrick(areaDataRef.current[`areas:${area}`]?.bricks ?? [], fixedBricksRef.current.get(area));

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

  // Template rules of an area (allowed bricks, limit, label).
  const areaRuleOfEl = (areaEl: HTMLElement | null): AreaRule => {
    const allowed = areaEl?.dataset.areaAllowed?.split(",").map((key) => key.trim()).filter(Boolean) ?? null;
    const limit = Number(areaEl?.dataset.areaLimit ?? 0);
    return { allowed: allowed && allowed.length > 0 ? allowed : null, limit: Number.isFinite(limit) && limit > 0 ? limit : 0, label: areaEl?.dataset.areaLabel ?? "", fixed: areaEl?.dataset.areaFixed || null };
  };
  // addRefusal explains why a brick cannot be added (null = allowed).
  const addRefusal = (area: string, type: string): string | null => {
    const rule = areaRuleOfEl(areaElOf(area));
    if (rule.fixed || (rule.allowed && !rule.allowed.includes(type))) {
      const label = brickTypesRef.current.find((brick) => brick.key === type)?.label ?? type;
      return t("documents.area_brick_not_allowed", { brick: label, area: rule.label || area });
    }
    if (rule.limit > 0) {
      const placed = bricksOf(area).filter((brick) => !rule.allowed || rule.allowed.includes(brick.type)).length;
      if (placed >= rule.limit) return t("documents.area_limit_reached", { area: rule.label || area, limit: String(rule.limit) });
    }
    return null;
  };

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

  const insertBrickElement = (area: string, instance: BrickInstance, afterID?: string | null) => {
    const areaEl = areaElOf(area);
    if (!areaEl) return;
    const brickEl = areaEl.ownerDocument.createElement("div");
    brickEl.className = "tonkago-brick";
    brickEl.setAttribute("data-brick", instance.type);
    brickEl.setAttribute("data-brick-id", instance.id);
    const placeholder = areaEl.ownerDocument.createElement("p");
    placeholder.className = "tonkago-brick-loading";
    placeholder.textContent = t("bricks.loading_preview");
    brickEl.appendChild(placeholder);
    const after = afterID ? brickElOf(area, afterID) : null;
    if (afterID === null) areaEl.insertBefore(brickEl, areaEl.querySelector(":scope > .tonkago-brick"));
    else if (after) areaEl.insertBefore(brickEl, after.nextSibling);
    else areaEl.appendChild(brickEl);
    injectBrick(areaEl, instance);
    void renderInsertedBrick(area, instance, brickEl, placeholder);
  };

  const addBrick = (area: string, type: string, afterID?: string | null) => {
    const refusal = addRefusal(area, type);
    if (refusal) {
      pushErrorToast(refusal);
      return;
    }
    const instance: BrickInstance = { id: newBrickID(), type, data: {} };
    const bricks = [...bricksOf(area)];
    const index = afterID ? bricks.findIndex((brick) => brick.id === afterID) : -1;
    bricks.splice(afterID === null ? 0 : index < 0 ? bricks.length : index + 1, 0, instance);
    write(area, bricks);
    insertBrickElement(area, instance, afterID);
  };

  useImperativeHandle(ref, () => ({
    addBrick: (area, type) => {
      if (!frameLoadedRef.current || !wysiwygStylesLoaded || !areas.includes(area) || !areaElOf(area) || !brickTypesRef.current.some((brick) => brick.key === type)) {
        return false;
      }
      // A rule refusal is reported by addBrick itself (toast).
      addBrick(area, type);
      return true;
    },
    qualityDocument: () => frameLoadedRef.current ? frameRef.current?.contentDocument ?? null : null,
    validateEditables: (publish) => {
      // The not-loaded gate only protects publishing: draft autosave
      // must never be silently dropped while the preview reloads
      // (e.g. right after a crop apply bumps the preview key), or
      // the write is lost until the next edit. Empty numeric field
      // registry during reload reads as valid; publish re-checks.
      if (publish && (!frameLoadedRef.current || !wysiwygStylesLoaded)) return t("editor.wait_loaded");
      if (publish) {
        const error = frameRef.current?.contentDocument?.querySelector<HTMLElement>('[data-tonkago-block-error]:not([data-tonkago-block-error=""])');
        if (error?.dataset.tonkagoBlockError) return error.dataset.tonkagoBlockError;
      }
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
      const marker = scope.querySelector<HTMLElement>(`[data-tonkago-editable="${CSS.escape(name)}"]:not([data-tonkago-fixed-snippet])`);
      if (!marker) return;
      try {
        const sep = previewURL.includes("?") ? "&" : "?";
        const html = await (await fetch(`${previewURL}${sep}r=${Date.now()}`, { credentials: "include" })).text();
        const parsed = new DOMParser().parseFromString(html, "text/html");
        const fresh = parsed.querySelector(`[data-tonkago-editable="${CSS.escape(name)}"]:not([data-tonkago-fixed-snippet])`);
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
    const refusal = addRefusal(area, brick.type);
    if (refusal) {
      pushErrorToast(refusal);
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

  const dropBrick = (element: HTMLElement, slot: number, fromID: string, type: string) => {
    const area = element.getAttribute("data-area") ?? "";
    const bricks = [...bricksOf(area)];
    if (type && brickTypesRef.current.some((item) => item.key === type)) {
      addBrick(area, type, slot === 0 ? null : bricks[slot - 1]?.id);
      return;
    }
    const from = bricks.findIndex((brick) => brick.id === fromID);
    if (from < 0 || slot === from || slot === from + 1) return;
    const moving = brickElOf(area, fromID);
    if (!moving) return;
    const before = bricks[slot] ? brickElOf(area, bricks[slot].id) : null;
    const [moved] = bricks.splice(from, 1);
    bricks.splice(slot > from ? slot - 1 : slot, 0, moved);
    element.insertBefore(moving, before);
    write(area, bricks);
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
    if (marker.dataset.tonkagoBrickStorage === "flat") {
      // Flat bricks keep the editable's keys in the brick data itself
      // (asset_id = "20", not asset_id = { asset_id: "20" }).
      patchBrickData(area, brickID, patch);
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

    const { fixed, label: areaLabel } = areaRuleOfEl(areaEl);
    brickEl.dataset.tonkagoInjected = "1";
    if (!fixed) {
      brickEl.draggable = true;
      brickEl.addEventListener("dragstart", (event) => {
        event.dataTransfer?.setData("text/tonkago-brick-id", brick.id);
      });
    }
    const controls = doc.createElement("div");
    controls.className = "tonkago-brick-controls";
    controls.setAttribute("role", "toolbar");
    controls.setAttribute("aria-label", t("bricks.controls_label", { type: brick.type }));
    const handle = doc.createElement("span");
    handle.className = "tonkago-brick-name";
    if (!fixed) handle.append(editorIcon(doc, "drag"));
    handle.append((fixed && areaLabel) || brickTypesRef.current.find((type) => type.key === brick.type)?.label || brick.type);
    controls.appendChild(handle);
    const button = (icon: string, title: string, handler: (element: HTMLButtonElement) => void) => {
      const element = toolbarButton(doc, icon, title, handler);
      controls.appendChild(element);
    };
    if (!fixed) button("add", t("bricks.add_after"), (element) => showBrickMenu(areaEl, element, brick.id));
    if (areaEl.dataset.tonkagoScheduledBlock === "true") {
      button("◷", t("bricks.schedule_edit"), () => {
        const existing = brickEl.querySelector(".tonkago-brick-schedule");
        if (existing) {
          existing.remove();
          return;
        }
        const panel = doc.createElement("div");
        panel.className = "tonkago-brick-schedule";
        panel.setAttribute("role", "group");
        panel.setAttribute("aria-label", t("bricks.schedule"));
        const from = doc.createElement("input");
        from.type = "datetime-local";
        from.value = localDateTimeValue(brick.visible_from);
        from.setAttribute("aria-label", t("bricks.visible_from"));
        const until = doc.createElement("input");
        until.type = "datetime-local";
        until.value = localDateTimeValue(brick.visible_until);
        until.setAttribute("aria-label", t("bricks.visible_until"));
        const error = doc.createElement("small");
        error.setAttribute("role", "alert");
        const apply = doc.createElement("button");
        apply.type = "button";
        apply.textContent = t("common.apply");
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
      button("settings", t("bricks.settings"), () => setBrickSettings({ area, brickID: brick.id }));
    }
    if (!fixed) {
      button("move-up", t("bricks.move_brick_up"), () => moveBrick(area, brick.id, -1));
      button("move-down", t("bricks.move_brick_down"), () => moveBrick(area, brick.id, 1));
      button("cut", t("bricks.cut"), () => cutBrick(area, brick.id));
      button("copy", t("bricks.copy"), () => copyBrick(area, brick.id));
      button("close", t("bricks.remove"), () => removeBrick(area, brick.id));
    }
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
    const menuArea = areaEl.getAttribute("data-area") ?? "";
    const rule = areaRuleOfEl(areaEl);
    const offered = brickTypesRef.current.filter((brickType) => !rule.allowed || rule.allowed.includes(brickType.key));
    const limitNote = offered.length > 0 ? addRefusal(menuArea, offered[0].key) : null;
    if (limitNote) {
      const note = doc.createElement("small");
      note.className = "tonkago-brick-menu-note";
      note.textContent = limitNote;
      menu.appendChild(note);
    }
    for (const brickType of limitNote ? [] : offered) {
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
      marker.classList.add("tonkago-editable-anchor");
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
    const context: EditableContext = {
      doc, marker, name, value,
      patch: (data) => patchEditable(marker, name, kind, data),
    };

    if (kind === "core/renderlet") {
      attachRenderletEditable(context);
      return;
    }

    if (kind === "core/block") {
      let ids: string[];
      try {
        ids = parseBlockItemIDs(marker.getAttribute("data-tonkago-data") ?? '{"items":[]}');
      } catch {
        marker.title = t("documents.invalid_blocks");
        marker.dataset.tonkagoInvalid = "true";
        return;
      }
      attachBlockEditor(doc, marker, name, ids, {
        makeID: newBrickID,
        inject: (field) => injectEditable(doc, field),
        save: (items, removed) => {
          for (const key of removed) numericFieldsRef.current.delete(key);
          if (marker.closest(".tonkago-brick")) patchEditable(marker, name, kind, { items });
          else onEditableChange(name, kind, { items }, removed);
        },
      });
      return;
    }

    if (kind === "image") {
      attachImageEditable(context, {
        csrfToken: csrfToken ?? "",
        pick: imageSelection.start,
        edit: setImageEdit,
        openAsset: (id) => void openAssetTab(id),
        locateAsset: (id) => locateInTree("asset", id),
        refreshPreview: () => onPreviewRefresh?.(name, marker.closest<HTMLElement>(".tonkago-brick")?.dataset.brickId),
      });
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
      attachPDFEditable(context, pdfSelection.start);
      return;
    }

    if (kind === "core/embed") {
      attachEmbedEditable(marker, (current, onOk) => {
        void uiPrompt(t("editor.embed_prompt"), current, { title: t("editor.embed_prompt_title") }).then((url) => {
          if (url !== null) onOk(url);
        });
      }, (data) => patchEditable(marker, name, kind, { url: data.url }));
      return;
    }

    if (kind === "core/video") {
      attachVideoEditable(marker, (select) => {
        videoSelection.start((id) => select(String(id)));
      }, (data) => patchEditable(marker, name, kind, { asset_id: data.asset_id }));
      return;
    }

    if (kind === "core/snippet" && marker.dataset.tonkagoFixedSnippet === "true") {
      const id = Number(value);
      if (Number.isSafeInteger(id) && id > 0) {
        attachFixedSnippet(marker, t("editor.open_snippet", { name }), () => void openInternalTarget("document", id));
      }
      return;
    }

    if (kind === "core/snippet") {
      attachSnippetEditable(context, snippetSelection.start);
      return;
    }

    if (kind === "core/relation" || kind === "core/relations") {
      attachRelationEditable(marker, kind, relationSelection.start, (data) => patchEditable(marker, name, kind, data));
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
      attachLinkEditable(context, {
        placeholder,
        edit: setLinkEdit,
        openTarget: (kind, id) => void openInternalTarget(kind, id),
      });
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
        message.textContent = t("editor.wysiwyg_error", { name, error: error instanceof Error ? error.message : t("wysiwyg.toolbar_invalid") });
        marker.insertAdjacentElement("afterend", message);
        return;
      }
      const editor = marker.matches(".tonkago-editable-wysiwyg")
        ? marker
        : marker.querySelector<HTMLElement>(".tonkago-editable-wysiwyg") ?? marker;
      buildWysiwygEditor(doc, editor, value, (html) => {
        marker.setAttribute("data-tonkago-value", html);
        patchEditable(marker, name, kind, { text: html });
      }, placeholder, "80px", wysiwygStyles, selectInternalLink, { inline: true, toolbar, placeholders: emailPlaceholdersRef.current }, resolveDroppedLink);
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

  const stopScrollbarRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopScrollbarRef.current?.(), []);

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
      const toolbarStyles = doc.createElement("link");
      toolbarStyles.rel = "stylesheet";
      toolbarStyles.href = new URL(toolbarURL, window.location.href).href;
      doc.head.appendChild(toolbarStyles);
      stopScrollbarRef.current?.();
      stopScrollbarRef.current = followStudioScrollbar(() => frameRef.current?.contentDocument);
      style.textContent = `${editorScrollbarCSS}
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
        /* Same look as the media field buttons, but in line with the link text. */
        .tonkago-link-controls button { position: static; }
        .tonkago-link-empty { opacity: .6; font-style: italic; }
 /* editor-style inline text: the value stands in the page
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
        .tonkago-inline-measure { position: fixed; top: 0; right: 100%; width: max-content; visibility: hidden; white-space: pre; font: inherit; letter-spacing: inherit; }
        /* Eye toggle: with the class on <html> every editable is
 outlined and labelled (Editor eye). Without it, fields
           stay quiet and only react on hover/focus. */
        html.tonkago-editables-visible [data-tonkago-editable]:not([data-tonkago-fixed-snippet]) > :not(.tonkago-brick-controls):not(.tonkago-toolbar):not(.tonkago-link-controls):not(.tonkago-inline-measure):not(.tonkago-editable-label):not(.tonkago-media-menu-btn):not(.tonkago-editor-icon-btn):not(.tonkago-media-menu) {
          outline: 1px dashed #9aa3ab !important; outline-offset: 2px;
        }
        html.tonkago-editables-visible [data-tonkago-editable]:not([data-tonkago-fixed-snippet]):hover > :not(.tonkago-brick-controls):not(.tonkago-toolbar):not(.tonkago-link-controls):not(.tonkago-inline-measure):not(.tonkago-editable-label):not(.tonkago-media-menu-btn):not(.tonkago-editor-icon-btn):not(.tonkago-media-menu),
        html.tonkago-editables-visible [data-tonkago-editable]:not([data-tonkago-fixed-snippet]):focus-within > :not(.tonkago-brick-controls):not(.tonkago-toolbar):not(.tonkago-link-controls):not(.tonkago-inline-measure):not(.tonkago-editable-label):not(.tonkago-media-menu-btn):not(.tonkago-editor-icon-btn):not(.tonkago-media-menu) {
          outline-color: #b86828 !important;
        }
        html.tonkago-editables-visible [data-tonkago-editable].tonkago-editable-self {
          outline: 1px dashed #9aa3ab !important; outline-offset: 2px;
        }
        html.tonkago-editables-visible [data-tonkago-editable].tonkago-editable-self:hover,
        html.tonkago-editables-visible [data-tonkago-editable].tonkago-editable-self:focus-within {
          outline-color: #b86828 !important;
        }
        .tonkago-brick-rejected { outline: 2px dashed #c0392b; outline-offset: 2px; opacity: .55; }
        .tonkago-brick-menu-note { display: block; padding: 6px 10px; color: #8a2a1f; max-width: 260px; }
        html.tonkago-editables-visible .tonkago-brick {
          outline: 1px dashed #9aa3ab !important; outline-offset: 1px;
        }
        html.tonkago-editables-visible .tonkago-brick:hover,
        html.tonkago-editables-visible .tonkago-brick:focus-within {
          outline-color: #b86828 !important;
        }
        html.tonkago-editables-visible .tonkago-editable-label { opacity: 1; }
        /* A headline's negative tracking can collapse a small editor label. */
        [data-tonkago-editable] > .tonkago-editable-label {
          all: initial;
          letter-spacing: normal !important;
          word-spacing: normal !important;
          text-transform: none !important;
          position: absolute; left: 0; top: -1.15em; z-index: 40;
          padding: 1px 5px; border-radius: 3px;
          background: #6b7280; color: #fff;
          font: 10px/1.4 system-ui, sans-serif !important; white-space: nowrap;
          pointer-events: none; opacity: 0; transition: opacity .12s ease;
        }
        [data-tonkago-editable]:hover > .tonkago-editable-label,
        [data-tonkago-editable]:focus-within > .tonkago-editable-label { opacity: 1; }
 /* Editor media drop zones: pale panel, dashed frame, icon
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
    if (!doc.documentElement.dataset.tonkagoBrickDrop) {
      doc.documentElement.dataset.tonkagoBrickDrop = "1";
      bindBrickDrop(doc, dropBrick);
    }
    const collectedRules: Record<string, AreaRule> = {};
    doc.querySelectorAll<HTMLElement>(".tonkago-area").forEach((areaEl) => {
      if (areaEl.closest("[data-tonkago-fixed-snippet]")) return;
      const area = areaEl.getAttribute("data-area") ?? "";
      const { fixed } = areaRuleOfEl(areaEl);
      if (fixed) {
        const brickEl = areaEl.querySelector<HTMLElement>(":scope > .tonkago-brick");
        if (!brickEl || brickEl.dataset.tonkagoInjected === "1") return;
        fixedBricksRef.current.set(area, fixedBricksRef.current.get(area) ?? { id: newBrickID(), type: fixed, data: {} });
        const brick = bricksOf(area).find((candidate) => candidate.type === fixed);
        if (!brick) return;
        brickEl.setAttribute("data-brick-id", brick.id);
        injectBrick(areaEl, brick);
        return;
      }
      if (!areas.includes(area)) {
        return;
      }
      collectedRules[area] = areaRuleOfEl(areaEl);
      areaEl.dataset.tonkagoPaletteInjected = "1";
      if (!areaEl.querySelector(":scope > .tonkago-toolbar")) {
        const toolbar = doc.createElement("div");
        toolbar.className = "tonkago-toolbar";
        const plus = doc.createElement("button");
        plus.append(editorIcon(doc, "add"), doc.createTextNode(" Brick"));
        plus.type = "button";
        plus.setAttribute("aria-label", t("bricks.add"));
        plus.addEventListener("click", () => showBrickMenu(areaEl, plus));
        toolbar.appendChild(plus);
        const paste = doc.createElement("button");
        paste.type = "button";
        paste.textContent = t("common.paste");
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
    onAreaRulesRef.current?.(collectedRules);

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
    for (const selection of [imageSelection, pdfSelection, videoSelection, snippetSelection, relationSelection]) selection.close();
    setImageEdit(null);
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
          thumbnail={imageEdit.thumbnail}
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
        filters={{ types: { document: ["document", "link"], asset: ["image", "document", "video", "audio", "other"] } }}
        title={t("link.pick_target")}
        selectionError={linkSelectionError}
        closeOnPick={false}
        onClose={() => setLinkSelection(null)}
        onPick={(kind, id) => { void chooseInternalLink(kind, id); }}
      />
      <ElementSelectionDialog
        selection={imageSelection}
        kinds={["asset"]}
        filters={{ types: { asset: ["image"] } }}
        title={t("selector.pick_image")}
      />
      <ElementSelectionDialog
        selection={pdfSelection}
        kinds={["asset"]}
        filters={{ types: { asset: ["document"] } }}
        title={t("selector.pick_pdf")}
      />
      <ElementSelectionDialog
        selection={videoSelection}
        kinds={["asset"]}
        filters={{ types: { asset: ["video"] } }}
        title={t("selector.pick_video")}
      />
      <ElementSelectionDialog
        selection={snippetSelection}
        kinds={["document"]}
        filters={{ types: { document: ["snippet"] } }}
        title={t("selector.pick_snippet")}
      />
      <ElementSelectionDialog
        selection={relationSelection}
        filters={{ types: { document: ["document", "snippet", "link", "email"], asset: ["image", "document", "video", "audio", "other"], object: ["object"] } }}
        title={t("selector.pick_element")}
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
