import { getDocument, listDocumentTranslations } from "../../api/documents";
import { listLanguages } from "../../api/languages";
import { actionProgress, uiConfirm, uiPickDocument, uiPrompt } from "../ui/dialogs";
// Studio SDK (ARCHITECTURE.md §Erweiterbarkeit, D4): the object native
// studio modules receive. It binds the host React instance (h/Fragment/
// render) so bundles never bundle React themselves, and exposes the
// registries plus studio services (tabs, toasts, tree refresh,
// session). The loader imports the bundle-delivered modules and runs
// their init function.
import { Fragment, createElement, useState } from "react";
import type { ReactNode } from "react";
import { type Root, createRoot } from "react-dom/client";

import type { PluginRegistration } from "../../api/endpoints";
import { t } from "../i18n";
import { studioUi, type StudioUi } from "./studioUi";
import { useAuthStore } from "../auth/authStore";
import { useTabsStore } from "../workspace/tabsStore";
import { useToastStore } from "../ui/toastStore";
import { SectionSubnav, type SectionSubnavProps } from "../ui/SectionSubnav";
import { useSdkStore, type ModuleEditorActionSpec, type ModuleFieldWidget, type ModuleMenuSpec, type ModuleNavSpec, type ModuleTabSpec, type ModuleWysiwygActionSpec, type ModuleDocumentPanelSpec, type ModuleImageToolSpec, type ModuleAssetTextToolSpec } from "./sdkStore";

export interface StudioSession {
  user_id: number;
  username: string;
  display_name: string;
  is_admin: boolean;
  perspective: string;
}

export interface StudioSdk {
  version: number;
  readonly ui: StudioUi;
  t: typeof t;
  // Host React bindings: bundles build vdom with these instead of
  // importing React, so the app keeps one React instance.
  h: typeof createElement;
  Fragment: typeof Fragment;
  useState: typeof useState;
  render: (container: Element, node: ReactNode) => () => void;
  SectionSubnav: (props: SectionSubnavProps) => ReactNode;
  // Registries.
  registerTab: (spec: ModuleTabSpec) => void;
  registerNav: (spec: ModuleNavSpec) => void;
  registerContextMenu: (spec: ModuleMenuSpec) => void;
  registerFieldWidget: (kind: string, widget: ModuleFieldWidget) => void;
  registerEditorAction: (spec: ModuleEditorActionSpec) => void;
  registerWysiwygAction: (spec: ModuleWysiwygActionSpec) => void;
  registerDocumentPanel: (spec: ModuleDocumentPanelSpec) => void;
  registerImageTool: (spec: ModuleImageToolSpec) => void;
  registerAssetTextTool: (spec: ModuleAssetTextToolSpec) => void;
  // Services.
  session: () => StudioSession | null;
  openTab: (tab: { module: string; title: string }) => void;
  toast: (message: string, kind?: string) => void;
  actionProgress: typeof actionProgress;
  chooseDocumentLanguage: (id: number, title: string, tree?: boolean) => Promise<{
    id: number; path: string; language: string; target_id?: number;
  } | null>;
  refreshTrees: () => void;
}

// sdkNavigate is bound by the studio layout (React Router navigate).
type NavigateFn = (path: string) => void;
let sdkNavigate: NavigateFn | null = null;

export function bindSdkNavigator(navigate: NavigateFn): () => void {
  sdkNavigate = navigate;
  return () => {
    if (sdkNavigate === navigate) {
      sdkNavigate = null;
    }
  };
}

let sdkInstance: StudioSdk | null = null;

export function getStudioSdk(): StudioSdk {
  if (sdkInstance) {
    return sdkInstance;
  }
  sdkInstance = {
    version: 1,
    actionProgress,
    async chooseDocumentLanguage(id, title, tree) {
      let [doc, languages] = await Promise.all([getDocument(id), listLanguages()]);
      if (tree) {
        const source = await uiPrompt(t("documents.translation_source"), "current", { title, options: [
          { value: "current", label: `${doc.path} [${doc.language}]` },
          { value: "pick", label: t("documents.translation_pick") },
        ] });
        if (!source) return null;
        if (source === "pick") {
          const picked = await uiPickDocument(t("documents.translation_source"), doc.type);
          if (!picked) return null;
          doc = await getDocument(picked);
        }
      }
      const options = languages.filter((row) => row.active && row.code !== doc.language)
        .map((row) => ({ value: row.code, label: `${row.name} [${row.code}]` }));
      if (!options.length) throw new Error(t("documents.no_target_language"));
      const language = await uiPrompt(`${doc.path} [${doc.language}] → ${t("documents.language")}`, options[0].value, { title, options });
      if (!language) return null;
      const selection = { id: doc.id, path: doc.path, language };
      if (!tree) return selection;
      const linked = (await listDocumentTranslations(doc.id)).find((row) => row.language === language);
      const target = await uiPrompt(t("documents.translation_target"), linked ? "linked" : "pick", {
        title, options: [
          ...(linked ? [{ value: "linked", label: `${linked.path} [${linked.language}]` }] : []),
          { value: "pick", label: t("documents.translation_pick") },
          ...(!linked ? [{ value: "auto", label: t("documents.translation_auto") }] : []),
        ],
      });
      if (!target) return null;
      const targetID = target === "pick" ? await uiPickDocument(t("documents.translation_target"), doc.type) : linked?.id;
      if (target !== "auto" && !targetID) return null;
      const dest = targetID ? await getDocument(targetID) : undefined;
      if (dest && (dest.language !== language || dest.site_id !== doc.site_id || dest.type !== doc.type || (linked && linked.id !== dest.id))) {
        throw new Error(t("documents.translation_invalid_target"));
      }
      const path = dest?.path ?? t("documents.translation_auto");
      if (!await uiConfirm(`${doc.path} [${doc.language}] → ${path} [${language}]`, { title })) return null;
      return { ...selection, target_id: dest?.id };
    },
    ui: studioUi,
    t,
    h: createElement,
    Fragment,
    useState,
    SectionSubnav,
    render: (container, node) => {
      const root: Root = createRoot(container);
      root.render(node);
      return () => root.unmount();
    },
    registerTab: (spec) => useSdkStore.getState().registerTab(spec),
    registerNav: (spec) => useSdkStore.getState().registerNav(spec),
    registerContextMenu: (spec) => useSdkStore.getState().registerContextMenu(spec),
    registerFieldWidget: (kind, widget) => useSdkStore.getState().registerFieldWidget(kind, widget),
    registerEditorAction: (spec) => useSdkStore.getState().registerEditorAction(spec),
    registerWysiwygAction: (spec) => useSdkStore.getState().registerWysiwygAction(spec),
    registerDocumentPanel: (spec) => useSdkStore.getState().registerDocumentPanel(spec),
    registerImageTool: (spec) => useSdkStore.getState().registerImageTool(spec),
    registerAssetTextTool: (spec) => useSdkStore.getState().registerAssetTextTool(spec),
    session: () => {
      const user = useAuthStore.getState().user;
      if (!user) {
        return null;
      }
      return {
        user_id: user.id,
        username: user.username,
        display_name: user.display_name,
        is_admin: user.is_admin,
        perspective: user.perspective ?? "content",
      };
    },
    openTab: (tab) => {
      const target = { kind: "module" as const, ref: tab.module, title: tab.title };
      useTabsStore.getState().openTab(target);
      sdkNavigate?.(`/admin/module/${encodeURIComponent(String(tab.module))}`);
    },
    toast: (message, kind = "info") => useToastStore.getState().push(message, kind),
    refreshTrees: () => window.dispatchEvent(new CustomEvent("tonkago:tree-changed")),
  };
  return sdkInstance;
}

type PluginModuleInfo = Pick<PluginRegistration, "key" | "studio_module">;

// validPluginModulePath reports whether a studio_module declaration
// stays inside the bundle's own plugin prefix: a plain relative
// path without scheme, host, fragment or traversal. Anything else
// is refused — the loader must never import code from a foreign
// origin into the authenticated studio.
export function validPluginModulePath(path: string): boolean {
  if (!path || path.length > 256) return false;
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.includes("#") || path.includes("\\") || path.includes("..") || path.includes("://")) return false;
  for (const ch of path) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

// loadStudioModules fetches the plugin registry and runs every bundle
// studio module. Returns the keys that loaded; failures log and skip so
// one broken bundle never blocks the studio. Only bundles the server
// already filtered by manifest permissions appear in the registry,
// and every module URL is re-validated to stay same-origin.
export async function loadStudioModules(
  fetchPlugins: () => Promise<PluginModuleInfo[]>,
  importModule: (url: string) => Promise<{ init?: (sdk: StudioSdk) => void | Promise<void> }>,
  active: () => boolean = () => true,
): Promise<string[]> {
  const plugins = await fetchPlugins();
  if (!active()) return [];
  useSdkStore.getState().reset();
  const loaded: string[] = [];
  for (const plugin of plugins) {
    if (!active()) break;
    if (!plugin.studio_module || !validPluginModulePath(plugin.studio_module)) {
      if (plugin.studio_module) {
        console.warn(`studio module path of bundle ${plugin.key} refused (not same-origin)`, plugin.studio_module);
      }
      continue;
    }
    const url = `/admin/plugins/${plugin.key}${plugin.studio_module}`;
    try {
      const module = await importModule(url);
      if (!active()) break;
      await module.init?.(getStudioSdk());
      loaded.push(plugin.key);
    } catch (err) {
      console.warn(`studio module of bundle ${plugin.key} failed to load`, err);
    }
  }
  return loaded;
}
