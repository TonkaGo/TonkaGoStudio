// Native studio module registries (ARCHITECTURE.md §Erweiterbarkeit,
// D4): bundles deliver a JS module next to their admin pages; its init
// function registers nav entries, workspace tabs, tree context-menu
// items, field widgets, editor-header actions and WYSIWYG toolbar
// actions through the studio SDK. The store keeps the registrations
// so React components subscribe to them like any other studio state.
// Bundles may also declare all of this declaratively in Go
// (tonkago.Integration / StudioModuleJS); the generated module calls
// the same registration functions.
import { create } from "zustand";

// NodeView is the structural subset of a tree node a context-menu
// action receives.
interface ModuleNodeView {
  id: number;
  key: string;
  path: string;
  type: string;
}

export interface ModuleTabSpec {
  // kind is the registry key; workspace tabs use kind "module" with
  // ref = this key.
  kind: string;
  title: string;
  // render receives the SDK and the tab ref and returns a vdom node
  // built with sdk.h (the host React instance).
  render: (sdk: unknown, ref: string) => unknown;
}

export interface ModuleNavSpec {
  key: string;
  label: string;
  icon?: string;
  // Show this entry as a direct button in the Studio icon rail.
  sidebar?: boolean;
  // module is the registered tab kind the entry opens.
  module: string;
  // Hide this bundle's iframe navigation while this entry is registered.
  replacesPlugin?: string;
  // parent groups the entry under the extensions section (same value
  // as the manifest navigation parent).
  parent?: string;
  // group places the entry in a built-in menu group ("media",
  // "communication", "seo", ...; same keys as the manifest navigation);
  // without a known group it lands in Extensions.
  group?: string;
}

export interface ModuleMenuSpec {
  kind: "document" | "asset" | "object";
  label: string;
  // Material Symbols name, by default "extension".
  icon?: string;
  // action receives the node the menu was opened on.
  action: (node: ModuleNodeView) => void;
}

// ModuleFieldWidget renders a native editor for one object field kind;
// it returns a vdom node built with sdk.h. The value is the raw string
// form (same contract as the generic widgets).
export interface ModuleFieldWidget {
  (field: unknown, value: string, onChange: (value: string) => void): unknown;
}

// ModuleEditorAction is one bundle action in a document/object
// editor header (the "Mehr" area). The action receives the element
// view and typically POSTs to the bundle endpoint; the studio only
// renders the button and the toast — logic stays in the bundle.
export interface ModuleEditorActionSpec {
  kind: "document" | "object";
  key: string;
  label: string;
  icon?: string;
  action: (node: ModuleNodeView) => void | Promise<void>;
}

// WysiwygActionInput is what a WYSIWYG toolbar action receives:
// the current selection HTML/text and the field it belongs to.
interface WysiwygActionInput {
  text: string;
  selection: string;
  field: string;
}

// ModuleWysiwygActionSpec is one bundle action in the shared
// rich-text toolbar. run resolves to the replacement text (HTML);
// the studio applies it to the selection — no bundle code runs in
// the editor beyond the fetch the bundle itself performs.
export interface ModuleWysiwygActionSpec {
  key: string;
  label: string;
  icon?: string;
  run: (input: WysiwygActionInput) => Promise<string>;
}

// DocumentPanelRequest is what a page-editor prompt panel sends to its
// bundle endpoint for one area: the prompt plus the page structure the
// editor knows (areas, allowed bricks and their fields).
export interface DocumentPanelRequest {
  id: number;
  prompt: string;
  area: string;
  language: string;
  areas: { name: string; allowed: string[] | null; limit: number }[];
  bricks: { key: string; label: string; description?: string; fields: { name: string; type: string; label?: string; options?: string[]; asset_types?: string[] }[] }[];
  history: { role: "user" | "assistant"; text: string }[];
  // The same for all areas of one prompt: the bundle logs it once.
  run?: string;
  // Proposal decisions of a "page" panel (apply/discard/undo).
  action?: "apply" | "discard" | "undo";
  proposal?: string;
}

// DocumentPanelProposal is a file change set a "page" panel proposes;
// nothing changes until the user applies it.
export interface DocumentPanelProposal {
  id: string;
  status: string;
  blocked: boolean;
  review: { ok: boolean; findings: string[] };
  // download marks a file the bundle only offers for download (e.g. Go
  // controllers, frontend sources): applying never writes it; content
  // carries the proposed text.
  files: { path: string; change: string; added: number; removed: number; diff: string; download?: boolean; content?: string }[];
}

export interface DocumentPanelResponse {
  message?: string;
  changed?: boolean;
  proposal?: DocumentPanelProposal;
}

// DocumentPanelHistory is the stored log of a panel for one page, oldest
// first; a message without a prompt of its own names the user as well.
interface DocumentPanelHistory {
  messages?: {
    role: "user" | "assistant" | "error";
    text: string;
    user?: string;
    at?: string;
    proposal?: DocumentPanelProposal;
  }[];
}

// ModuleDocumentPanelSpec is one prompt panel in the settings sidebar
// of the page editor (declarative: Integration.DocumentPanels).
export interface ModuleDocumentPanelSpec {
  key: string;
  label: string;
  icon?: string;
  description?: string;
  placeholder?: string;
  // "areas" (default): one request per brick area; "page": one request
  // for the page, answered with a file proposal.
  mode?: "areas" | "page";
  // permission hides the panel for users without this global right.
  permission?: string;
  // Panels with the same group form one sidebar section with a mode
  // switch (label = the mode name); groupLabel/groupIcon title it.
  group?: string;
  groupLabel?: string;
  groupIcon?: string;
  send: (payload: DocumentPanelRequest) => Promise<DocumentPanelResponse>;
  // history loads the stored log of a page (optional).
  history?: (documentId: number) => Promise<DocumentPanelHistory>;
}

// ImageToolRequest is what an image-editor tool sends to its bundle:
// generate a preview from a prompt/preset (+ optional mask PNG as a data
// URL, painted area opaque, same aspect as the image), apply a preview
// as a new asset version, or discard it.
interface ImageToolRequest {
  action: "generate" | "apply" | "discard";
  asset_id: number;
  prompt?: string;
  preset?: string;
  mask?: string;
  token?: string;
}

interface ImageToolResponse {
  message?: string;
  token?: string;
  // Same-origin URL inside the bundle prefix (checked by the module).
  preview_url?: string;
  width?: number;
  height?: number;
}

export interface ModuleImageToolPreset {
  key: string;
  label: string;
  icon?: string;
  needsMask?: boolean;
}

// ModuleImageToolSpec is one tool of the image editor toolbar
// (declarative: Integration.ImageTools).
export interface ModuleImageToolSpec {
  key: string;
  label: string;
  icon?: string;
  description?: string;
  placeholder?: string;
  permission?: string;
  presets: ModuleImageToolPreset[];
  send: (payload: ImageToolRequest) => Promise<ImageToolResponse>;
}

// ModuleAssetTextToolSpec suggests texts and tags for an image
// (declarative: Integration.AssetTextTools). The answer is checked in
// features/assets/assetSuggestions.ts.
export interface ModuleAssetTextToolSpec {
  key: string;
  label: string;
  icon?: string;
  description?: string;
  permission?: string;
  send: (payload: { asset_id: number; tags: { id: number; name: string }[] }) => Promise<unknown>;
}

interface SdkState {
  tabs: Record<string, ModuleTabSpec>;
  nav: ModuleNavSpec[];
  menus: ModuleMenuSpec[];
  widgets: Record<string, ModuleFieldWidget>;
  editorActions: ModuleEditorActionSpec[];
  wysiwygActions: ModuleWysiwygActionSpec[];
  documentPanels: ModuleDocumentPanelSpec[];
  imageTools: ModuleImageToolSpec[];
  assetTextTools: ModuleAssetTextToolSpec[];
  registerTab: (spec: ModuleTabSpec) => void;
  registerNav: (spec: ModuleNavSpec) => void;
  registerContextMenu: (spec: ModuleMenuSpec) => void;
  registerFieldWidget: (kind: string, widget: ModuleFieldWidget) => void;
  registerEditorAction: (spec: ModuleEditorActionSpec) => void;
  registerWysiwygAction: (spec: ModuleWysiwygActionSpec) => void;
  registerDocumentPanel: (spec: ModuleDocumentPanelSpec) => void;
  registerImageTool: (spec: ModuleImageToolSpec) => void;
  registerAssetTextTool: (spec: ModuleAssetTextToolSpec) => void;
  // reset clears every registry before a module reload.
  reset: () => void;
}

export const useSdkStore = create<SdkState>((set) => ({
  tabs: {},
  nav: [],
  menus: [],
  widgets: {},
  editorActions: [],
  wysiwygActions: [],
  documentPanels: [],
  imageTools: [],
  assetTextTools: [],

  registerTab: (spec) => {
    if (!spec.kind || !spec.title || typeof spec.render !== "function") {
      return;
    }
    set((state) => ({ tabs: { ...state.tabs, [spec.kind]: spec } }));
  },

  registerNav: (spec) => {
    if (!spec.key || !spec.label || !spec.module) {
      return;
    }
    set((state) => ({
      nav: [...state.nav.filter((entry) => entry.key !== spec.key), spec],
    }));
  },

  registerContextMenu: (spec) => {
    if (!spec.label || typeof spec.action !== "function") {
      return;
    }
    if (spec.kind !== "document" && spec.kind !== "asset" && spec.kind !== "object") {
      return;
    }
    set((state) => ({ menus: [...state.menus, spec] }));
  },

  registerFieldWidget: (kind, widget) => {
    if (!kind || typeof widget !== "function") {
      return;
    }
    set((state) => ({ widgets: { ...state.widgets, [kind]: widget } }));
  },

  registerEditorAction: (spec) => {
    if (!spec.key || !spec.label || typeof spec.action !== "function") {
      return;
    }
    if (spec.kind !== "document" && spec.kind !== "object") {
      return;
    }
    set((state) => ({
      editorActions: [...state.editorActions.filter((entry) => !(entry.kind === spec.kind && entry.key === spec.key)), spec],
    }));
  },

  registerWysiwygAction: (spec) => {
    if (!spec.key || !spec.label || typeof spec.run !== "function") {
      return;
    }
    set((state) => ({
      wysiwygActions: [...state.wysiwygActions.filter((entry) => entry.key !== spec.key), spec],
    }));
  },

  registerDocumentPanel: (spec) => {
    if (!spec.key || !spec.label || typeof spec.send !== "function") {
      return;
    }
    set((state) => ({
      documentPanels: [...state.documentPanels.filter((entry) => entry.key !== spec.key), spec],
    }));
  },

  registerImageTool: (spec) => {
    if (!spec.key || !spec.label || typeof spec.send !== "function") {
      return;
    }
    const presets = Array.isArray(spec.presets) ? spec.presets.filter((preset) => preset && preset.key && preset.label) : [];
    set((state) => ({
      imageTools: [...state.imageTools.filter((entry) => entry.key !== spec.key), { ...spec, presets }],
    }));
  },

  registerAssetTextTool: (spec) => {
    if (!spec.key || !spec.label || typeof spec.send !== "function") {
      return;
    }
    set((state) => ({
      assetTextTools: [...state.assetTextTools.filter((entry) => entry.key !== spec.key), spec],
    }));
  },

  reset: () => set({ tabs: {}, nav: [], menus: [], widgets: {}, editorActions: [], wysiwygActions: [], documentPanels: [], imageTools: [], assetTextTools: [] }),
}));
