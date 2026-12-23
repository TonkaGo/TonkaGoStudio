import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { studioPath } from "./tabRoutes";
import { useTabsStore, type TabKind } from "./tabsStore";

/** The open section of an editor tab. It lives in the tab and in the URL. */
export function useTabPanel<Panel extends string>(
  kind: TabKind,
  ref: number,
  first: Panel,
): [Panel, (panel: Panel, options?: { replace?: boolean }) => void] {
  const key = `${kind}:${ref}`;
  const panel = useTabsStore((state) => state.tabs.find((tab) => tab.key === key)?.panel) as Panel | "" | undefined;
  const navigate = useNavigate();
  const select = useCallback((next: Panel, options?: { replace?: boolean }) => {
    const store = useTabsStore.getState();
    const stored = next === first ? "" : next;
    if ((store.tabs.find((tab) => tab.key === key)?.panel ?? "") === stored) return;
    store.setPanel(key, stored);
    if (store.activeKey === key) navigate(studioPath({ kind, ref, panel: stored }), options);
  }, [first, key, kind, navigate, ref]);
  return [panel || first, select];
}
