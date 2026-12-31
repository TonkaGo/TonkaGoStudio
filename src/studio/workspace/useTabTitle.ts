import { useEffect, useRef } from "react";

import { getAsset } from "../../api/assets";
import { getDocument } from "../../api/documents";
import { getObject } from "../../api/endpoints";
import { useTabsStore, type StudioTab, type TabKind } from "./tabsStore";

/** Names the tab of an element after its path as soon as that is known. */
export function useTabTitle(kind: TabKind, ref: number, path: string | undefined) {
  useEffect(() => {
    if (ref && path) useTabsStore.getState().setTitle(`${kind}:${ref}`, path);
  }, [kind, ref, path]);
}

const loadPath: Partial<Record<TabKind, (id: number) => Promise<string>>> = {
  document: async (id) => (await getDocument(id)).path,
  asset: async (id) => (await getAsset(id)).path,
  object: async (id) => (await getObject(id)).object.path,
};

/** Asks once for the path of each tab in the background that shows only an ID. */
export function useMissingTabTitles(tabs: StudioTab[], activeKey: string | null) {
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const { key, kind, ref, title } of tabs) {
      const load = loadPath[kind];
      // The open editor loads its element itself.
      if (!load || typeof ref !== "number" || !ref || key === activeKey || title.startsWith("/") || asked.current.has(key)) continue;
      asked.current.add(key);
      load(ref)
        .then((path) => { if (path) useTabsStore.getState().setTitle(key, path); })
        // Deleted or without the right to see it: the ID stays.
        .catch(() => undefined);
    }
  }, [tabs, activeKey]);
}
