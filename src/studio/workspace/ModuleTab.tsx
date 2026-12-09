// ModuleTab renders one native studio module tab: the registered spec's
// vdom is mounted into the tab container with the host React root.
import { useEffect, useRef, type ReactNode } from "react";

import { getStudioSdk } from "../sdk/studioSdk";
import { useSdkStore } from "../sdk/sdkStore";

export function ModuleTab({ moduleRef }: { moduleRef: string }) {
  const spec = useSdkStore((state) => state.tabs[moduleRef]);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!spec || !container.current) {
      return;
    }
    const node = spec.render(getStudioSdk(), moduleRef) as ReactNode;
    const element = container.current;
    const unmount = getStudioSdk().render(element, node);
    return () => {
      unmount();
    };
  }, [spec, moduleRef]);

  if (!spec) {
    return <p className="tree-empty">Modul nicht geladen.</p>;
  }
  return <div className="module-tab" ref={container} />;
}
