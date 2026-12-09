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
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { apiJson } from "../../../api/client";
import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import type { WysiwygStyle } from "../../../api/documents";
import { ElementSelector, type ElementSelectorKind } from "../../ui/ElementSelector";
import { BrickSettingsModal } from "./BrickSettingsModal";
import { LinkEditModal, readLinkValues, type LinkValues } from "./LinkEditModal";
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

interface BrickInstance {
  id: string;
  type: string;
  data: Record<string, unknown>;
}

// BrickField mirrors the manifest field of a brick extension.
export interface BrickField {
  name: string;
  label?: string;
  type: string;
  options?: { value: string; label: string }[];
}

import { buildWysiwygEditor } from "../../wysiwyg";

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
}

interface Props {
  areas: string[];
  areaData: Record<string, { bricks: BrickInstance[] }>;
  onChange: (areaData: Record<string, { bricks: BrickInstance[] }>) => void;
  onEditableChange: (name: string, type: string, patch: Record<string, unknown>) => void;
  previewURL: string;
  reloadKey: number;
  brickTypes: BrickTypeView[];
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
  return ["input", "textarea", "wysiwyg", "image", "link", "select"].includes(kind);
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

export const IframeLayoutEditor = forwardRef<IframeLayoutEditorHandle, Props>(function IframeLayoutEditor(
  { areas, areaData, onChange, onEditableChange, previewURL, reloadKey, brickTypes }, ref,
) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const frameLoadedRef = useRef(false);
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
  const [thumbnailNames, setThumbnailNames] = useState<string[] | null>(null);
  const [thumbnailError, setThumbnailError] = useState<string | null>(null);
  const [brickSettings, setBrickSettings] = useState<{ area: string; brickID: string } | null>(null);

  areaDataRef.current = areaData;
  brickTypesRef.current = brickTypes;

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
      setLinkSelectionError(error instanceof Error ? error.message : "Link-Ziel konnte nicht geöffnet werden.");
    }
  };
  const chooseInternalLink = async (kind: ElementSelectorKind, id: number) => {
    const selection = linkSelection;
    if (!selection || (kind !== "document" && kind !== "asset")) return;
    try {
      if (kind === "document") {
        const document = await getDocument(id);
        if (document.type !== "page" && document.type !== "link") {
          throw new Error("Bitte eine Seite oder ein Link-Dokument auswählen.");
        }
      } else {
        const asset = await getAsset(id);
        if (asset.type === "folder") throw new Error("Asset-Ordner können nicht verlinkt werden.");
      }
      selection.onPick(kind === "document" ? `/_tonkago/document/${id}` : `/asset/${id}`);
      setLinkSelectionError(null);
    } catch (error) {
      setLinkSelectionError(error instanceof Error ? error.message : "Link-Ziel konnte nicht ausgewählt werden.");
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

  // Brick field metadata comes from the loaded extension registry; the
  // first asset field of a brick is the drop target for asset drags.
  const fieldsOf = (type: string): BrickField[] => brickTypesRef.current.find((brick) => brick.key === type)?.fields ?? [];
  const assetFieldOf = (type: string): string | null =>
    fieldsOf(type).find((field) => field.type === "asset")?.name ?? null;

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

  const addBrick = (area: string, type: string, afterID?: string) => {
    const instance: BrickInstance = { id: newBrickID(), type, data: {} };
    const bricks = [...bricksOf(area)];
    const index = afterID ? bricks.findIndex((brick) => brick.id === afterID) : -1;
    bricks.splice(index < 0 ? bricks.length : index + 1, 0, instance);
    write(area, bricks);
    const areaEl = areaElOf(area);
    if (areaEl) {
      const brickEl = areaEl.ownerDocument.createElement("div");
      brickEl.className = "tonkago-brick";
      brickEl.setAttribute("data-brick", type);
      brickEl.setAttribute("data-brick-id", instance.id);
      const placeholder = areaEl.ownerDocument.createElement("p");
      placeholder.className = "tonkago-empty";
      placeholder.textContent = `Neuer Brick „${type}“ — Felder unten ausfüllen.`;
      brickEl.appendChild(placeholder);
      const after = afterID ? brickElOf(area, afterID) : null;
      if (after) areaEl.insertBefore(brickEl, after.nextSibling);
      else areaEl.appendChild(brickEl);
      injectBrick(areaEl, instance);
    }
  };

  useImperativeHandle(ref, () => ({
    addBrick: (area, type) => {
      if (!frameLoadedRef.current || !wysiwygStylesLoaded || !areas.includes(area) || !areaElOf(area) || !brickTypesRef.current.some((brick) => brick.key === type)) {
        return false;
      }
      addBrick(area, type);
      return true;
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
    const areaEl = areaElOf(area);
    if (areaEl) {
      const brickEl = areaEl.ownerDocument.createElement("div");
      brickEl.className = "tonkago-brick";
      brickEl.setAttribute("data-brick", instance.type);
      brickEl.setAttribute("data-brick-id", instance.id);
      areaEl.appendChild(brickEl);
      injectBrick(areaEl, instance);
    }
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

  const patchBrick = (area: string, brickID: string, field: string, value: string) => {
    write(
      area,
      bricksOf(area).map((brick) =>
        brick.id === brickID ? { ...brick, data: { ...brick.data, [field]: value } } : brick,
      ),
    );
    // Drop the "Neuer Brick" placeholder as soon as content is typed.
    const brickEl = brickElOf(area, brickID);
    brickEl?.querySelectorAll(".tonkago-empty").forEach((el) => el.remove());
  };

  // dropAssetOnBrick handles an asset dragged from the asset tree onto
  // a brick with an asset field: set the field and show the image
  // immediately.
  const dropAssetOnBrick = (area: string, brickID: string, brickType: string, assetID: string) => {
    const id = String(Number(assetID));
    const assetField = assetFieldOf(brickType);
    if (!id || id === "NaN" || !assetField) {
      return;
    }
    patchBrick(area, brickID, assetField, id);
    const brickEl = brickElOf(area, brickID);
    if (!brickEl) {
      return;
    }
    // Replace any rendered image or empty hint with the dropped asset.
    brickEl.querySelectorAll("img, .tonkago-empty").forEach((el) => el.remove());
    const img = brickEl.ownerDocument.createElement("img");
    img.src = `/admin/api/v1/assets/${encodeURIComponent(id)}/content`;
    img.alt = "";
    img.style.cssText = "max-width:100%;display:block;";
    const controls = brickEl.querySelector(".tonkago-brick-controls");
    if (controls && controls.nextSibling) {
      brickEl.insertBefore(img, controls.nextSibling);
    } else {
      brickEl.prepend(img);
    }
    const input = brickEl.querySelector<HTMLInputElement>(`input[data-field="${assetField}"]`);
    if (input) {
      input.value = id;
    }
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
    const acceptsAsset = assetFieldOf(brick.type) !== null;
    brickEl.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (acceptsAsset && isImageDrag(event)) {
        brickEl.style.outline = "2px dashed #4a7c8f";
      }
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
      const assetID = event.dataTransfer?.getData("text/tonkago-asset");
      if (assetID && acceptsAsset && isImageDrag(event)) {
        dropAssetOnBrick(area, brick.id, brick.type, assetID);
        return;
      }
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
    if (brickTypesRef.current.find((type) => type.key === brick.type)?.settings?.length) {
      button("settings", "Block-Einstellungen", () => setBrickSettings({ area, brickID: brick.id }));
    }
    button("move-up", "Block nach oben", () => moveBrick(area, brick.id, -1));
    button("move-down", "Block nach unten", () => moveBrick(area, brick.id, 1));
    button("cut", "Block ausschneiden", () => cutBrick(area, brick.id));
    button("copy", "Block kopieren", () => copyBrick(area, brick.id));
    button("close", "Block entfernen", () => removeBrick(area, brick.id));
    brickEl.insertBefore(controls, brickEl.firstChild);

    // Inline inputs for the brick fields, driven by the extension
    // manifest (wysiwyg gets the rich text editor, textarea a plain
    // textarea, everything else an input).
    for (const field of fieldsOf(brick.type)) {
      if (field.type === "wysiwyg") {
        buildWysiwygEditor(doc, brickEl, String(brick.data[field.name] ?? ""), (html) =>
          patchBrick(area, brick.id, field.name, html), field.label || field.name, "80px", wysiwygStyles, selectInternalLink);
        continue;
      }
      const isMultiline = field.type === "textarea";
      let widget: HTMLInputElement | HTMLTextAreaElement;
      if (isMultiline) {
        const textarea = doc.createElement("textarea");
        textarea.value = String(brick.data[field.name] ?? "");
        widget = textarea;
      } else {
        const input = doc.createElement("input");
        input.value = String(brick.data[field.name] ?? "");
        widget = input;
      }
      widget.placeholder = field.label || field.name;
      widget.setAttribute("data-field", field.name);
      widget.style.cssText = "display:block;width:100%;margin-top:4px;font-size:12px;";
      if (isMultiline) {
        (widget as HTMLTextAreaElement).rows = 3;
      }
      widget.addEventListener("input", () => patchBrick(area, brick.id, field.name, widget.value));
      brickEl.appendChild(widget);
      if (field.type === "link") {
        const choose = doc.createElement("button");
        choose.type = "button";
        choose.textContent = "Internes Ziel auswählen";
        choose.addEventListener("click", () => selectInternalLink((url) => {
          widget.value = url;
          patchBrick(area, brick.id, field.name, url);
        }));
        brickEl.appendChild(choose);
      }
    }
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

  // injectEditable attaches an input (or drop target) to one template
  // placed editable marker.
  const injectEditable = (doc: Document, marker: HTMLElement) => {
    const name = marker.getAttribute("data-tonkago-editable") ?? "";
    const kind = marker.getAttribute("data-tonkago-type") ?? "input";
    const value = marker.getAttribute("data-tonkago-value") ?? "";
    const placeholder = marker.getAttribute("data-tonkago-placeholder") ?? name;

    if (kind === "image") {
      // Drop target: an asset dragged from the tree sets asset_id and
      // shows the picture inside the marker; editor-style alt/title/
      // link fields sit below the picture.
      let imageData: Record<string, unknown> = {};
      try {
        imageData = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "{}") as Record<string, unknown>;
      } catch {
        imageData = {};
      }
      
      marker.style.display = "flex";
      marker.style.flexDirection = "column";
      marker.style.gap = "12px";
      marker.style.maxWidth = "600px";
      
      // Image display area with context menu
      const imageContainer = doc.createElement("div");
      imageContainer.style.cssText = "border:2px dashed #4a7c8f;border-radius:4px;padding:16px;background:#fafafa;min-height:150px;display:flex;align-items:center;justify-content:center;position:relative;";
      
      // Helper to show/hide the menu
      let menuOpen = false;
      
      // Create context menu button (3 dots) top-right
      const menuBtn = doc.createElement("button");
      menuBtn.type = "button";
      menuBtn.appendChild(editorIcon(doc, "menu"));
      menuBtn.title = "Bildoptionen";
      menuBtn.setAttribute("aria-label", "Bildoptionen");
      menuBtn.style.cssText = "position:absolute;top:8px;right:8px;background:#fff;border:1px solid #ccc;border-radius:3px;padding:2px 6px;cursor:pointer;font-size:14px;color:#333;z-index:10;";
      
      // Create dropdown menu
      const dropdownMenu = doc.createElement("div");
      dropdownMenu.style.cssText = "display:none;position:absolute;top:30px;right:8px;background:#fff;border:1px solid #ccc;border-radius:3px;box-shadow:0 2px 8px rgba(0,0,0,0.15);z-index:20;min-width:200px;";
      
      const actions = [
        { label: "Zuschnitt", key: "crop", icon: "crop" },
        { label: "Marker", key: "marker", icon: "marker" },
        { label: "Öffnen", key: "open", icon: "open" },
        { label: "Im Baum", key: "tree", icon: "tree" },
        { label: "Suche", key: "search", icon: "search" },
        { label: "Hochladen", key: "upload", icon: "upload" },
        { label: "Leer", key: "clear", icon: "delete" },
      ];
      
      const closeMenu = () => {
        dropdownMenu.style.display = "none";
        menuOpen = false;
      };
      
      for (const action of actions) {
        const item = doc.createElement("div");
        item.append(editorIcon(doc, action.icon), doc.createTextNode(action.label));
        item.style.cssText = "display:flex;align-items:center;gap:8px;padding:8px 12px;cursor:pointer;font-size:12px;border-bottom:1px solid #eee;";
        item.addEventListener("mouseenter", () => {
          item.style.background = "#f0f0f0";
        });
        item.addEventListener("mouseleave", () => {
          item.style.background = "transparent";
        });
        item.addEventListener("click", (e) => {
          e.stopPropagation();
          if (action.key === "clear") {
            imageData = { ...imageData, asset_id: "" };
            marker.setAttribute("data-tonkago-value", "");
            onEditableChange(name, "image", imageData);
            // Clear image but keep container
            imageContainer.querySelectorAll("img").forEach((el) => el.remove());
          }
          closeMenu();
        });
        dropdownMenu.appendChild(item);
      }
      
      menuBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        menuOpen = !menuOpen;
        dropdownMenu.style.display = menuOpen ? "block" : "none";
      });
      
      // Close menu when clicking outside (use capture phase)
      doc.addEventListener(
        "click",
        (e) => {
          if (menuOpen && e.target !== menuBtn && !dropdownMenu.contains(e.target as Node)) {
            closeMenu();
          }
        },
        true
      );
      
      imageContainer.appendChild(menuBtn);
      imageContainer.appendChild(dropdownMenu);
       
      // Create settings section
      const settingsContainer = doc.createElement("div");
      settingsContainer.style.cssText = "background:#f5f5f5;border:1px solid #ddd;border-radius:4px;padding:12px;";
       
      // Settings header
      const settingsHeader = doc.createElement("div");
      settingsHeader.append(editorIcon(doc, "settings"), doc.createTextNode("Einstellungen"));
      settingsHeader.style.cssText = "display:flex;align-items:center;gap:6px;font-weight:bold;font-size:12px;margin-bottom:8px;color:#333;";
      settingsContainer.appendChild(settingsHeader);
       
      const showImage = (assetID: string) => {
        imageContainer.querySelectorAll("img, .tonkago-empty").forEach((el) => el.remove());
        const img = doc.createElement("img");
        img.src = `/admin/api/v1/assets/${encodeURIComponent(assetID)}/content`;
        img.alt = String(imageData.alt ?? "");
        img.title = String(imageData.title ?? "");
        img.style.cssText = "max-width:100%;max-height:400px;height:auto;border-radius:3px;";
        imageContainer.appendChild(img);
      };
      
      // Add alt, title and link inputs in settings
      const fields: [string, string][] = [
        ["alt", "Alternativtext"],
        ["title", "Titel"],
        ["link", "Verlinkung (URL)"],
      ];
      for (const [field, label] of fields) {
        const wrapper = doc.createElement("div");
        wrapper.style.cssText = "margin-bottom:8px;";
         
        const labelEl = doc.createElement("label");
        labelEl.textContent = label;
        labelEl.style.cssText = "display:block;font-size:11px;color:#666;margin-bottom:3px;font-weight:500;";
        wrapper.appendChild(labelEl);
         
        const input = doc.createElement("input");
        input.value = String(imageData[field] ?? "");
        input.placeholder = label;
        input.setAttribute("data-field", field);
        input.style.cssText = "display:block;width:100%;padding:6px;font-size:12px;border:1px solid #ccc;border-radius:3px;box-sizing:border-box;";
        input.addEventListener("input", () => {
          imageData = { ...imageData, [field]: input.value };
          onEditableChange(name, "image", imageData);
          if (field !== "link") {
            showImage(String(imageData.asset_id ?? ""));
          }
        });
        wrapper.appendChild(input);
         
        if (field === "link") {
          const choose = doc.createElement("button");
          choose.type = "button";
          choose.textContent = "Internes Link-Ziel auswählen";
          choose.style.cssText = "width:100%;padding:5px;margin-top:4px;font-size:11px;background:#e8f4f8;border:1px solid #4a7c8f;border-radius:3px;cursor:pointer;color:#333;";
          choose.addEventListener("click", () => selectInternalLink((url) => {
            input.value = url;
            imageData = { ...imageData, link: url };
            onEditableChange(name, "image", imageData);
          }));
          wrapper.appendChild(choose);
        }
         
        settingsContainer.appendChild(wrapper);
      }
      marker.appendChild(settingsContainer);
      marker.appendChild(imageContainer);
       
      marker.addEventListener("dragover", (event) => {
        event.preventDefault();
        if (isImageDrag(event)) {
          imageContainer.style.background = "#e8f4f8";
          imageContainer.style.borderColor = "#2d5a6f";
        }
      });
      marker.addEventListener("dragleave", () => {
        imageContainer.style.background = "#fafafa";
        imageContainer.style.borderColor = "#4a7c8f";
      });
      marker.addEventListener("drop", (event) => {
        event.preventDefault();
        imageContainer.style.background = "#fafafa";
        imageContainer.style.borderColor = "#4a7c8f";
        const assetID = event.dataTransfer?.getData("text/tonkago-asset");
        const id = assetID ? String(Number(assetID)) : "";
        if (!id || id === "NaN" || !isImageDrag(event)) {
          return;
        }
        imageData = { ...imageData, asset_id: id };
        marker.setAttribute("data-tonkago-value", id);
        onEditableChange(name, "image", imageData);
        showImage(id);
      });
      
      // Alt-text input at the bottom - simple input field
      const altInput = doc.createElement("input");
      altInput.type = "text";
      altInput.value = String(imageData.alt ?? "");
      altInput.placeholder = "Alternativtext eingeben";
      altInput.style.cssText = "display:block;width:100%;padding:4px;font-size:12px;border:none;border-bottom:1px solid #ddd;box-sizing:border-box;background:transparent;";
      altInput.addEventListener("input", () => {
        imageData = { ...imageData, alt: altInput.value };
        onEditableChange(name, "image", imageData);
      });
      marker.appendChild(altInput);
      
      // Show existing image if present
      const existingAsset = String(imageData.asset_id ?? "");
      if (existingAsset) {
        showImage(existingAsset);
      }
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
        onEditableChange(name, "select", { text: select.value });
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
            onEditableChange(name, "link", { ...next });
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
      marker.appendChild(controls);
      syncControls();
      return;
    }

    // Rich text editor for wysiwyg markers (editor-style editing in
    // the real page), input for one-line, textarea for plain multiline.
    // Custom editable types (disk-loaded bundles) declare their widget
    // as data-tonkago-editor-kind; unknown kinds fall back to input.
    if (kind === "wysiwyg") {
      buildWysiwygEditor(doc, marker, value, (html) => {
        marker.setAttribute("data-tonkago-value", html);
        onEditableChange(name, kind, { text: html });
      }, placeholder, "80px", wysiwygStyles, selectInternalLink);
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
      onEditableChange(name, kind, { text: widget.value });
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
            areaEl.style.outline = "2px dashed #4a7c8f";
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
        injectBrick(areaEl, brick);
      });
    });

    // Template placed editables: attach widgets to every marker.
    doc.querySelectorAll<HTMLElement>("[data-tonkago-editable]").forEach((marker) => {
      if (marker.dataset.tonkagoInjected === "1") {
        return;
      }
      marker.dataset.tonkagoInjected = "1";
      injectEditable(doc, marker);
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
  }, [previewURL, reloadKey]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) {
      return;
    }
    const onLoad = () => {
      frameLoadedRef.current = true;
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
          Projekt-Formatvorlagen konnten nicht geladen werden: {wysiwygStylesError}
        </div>
      )}
      {linkSelectionError && <p role="alert">{linkSelectionError}</p>}
      {thumbnailError && <p role="alert">Thumbnails konnten nicht geladen werden: {thumbnailError}</p>}
      {clipboard && (
        <div className="clipboard-hint">
          Brick „{clipboard.type}“ in der Zwischenablage — Einfügen in der Ziel-Area.
        </div>
      )}
      <iframe
        ref={frameRef}
        src={`${previewURL}${previewURL.includes("?") ? "&" : "?"}r=${reloadKey}`}
        title="Layout-Bearbeitung"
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
      <ElementSelector
        open={linkSelection !== null}
        kinds={["document", "asset"]}
        title="Internes Link-Ziel auswählen"
        onClose={() => setLinkSelection(null)}
        onPick={(kind, id) => { void chooseInternalLink(kind, id); }}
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
            write(brickSettings.area, bricksOf(brickSettings.area).map((brick) =>
              brick.id === brickSettings.brickID ? { ...brick, data: { ...brick.data, ...values } } : brick,
            ));
            setBrickSettings(null);
          }}
        />
      )}
    </div>
  );
});
