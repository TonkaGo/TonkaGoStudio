// Plugin bridge host: the studio side of the bundle iframe bridge
// (ARCHITECTURE.md §Erweiterbarkeit). Handles bridge actions and the
// element selector for plugin requests; toasts live in the global
// ToastStack. Mounted once in the layout.
import { t as translate, useT } from "./i18n";
import { useCallback, useEffect, useState } from "react";

import { useAuthStore } from "./auth/authStore";
import { useOpenTab } from "./workspace/tabRoutes";
import { initPluginBridge, type BridgeSession, type PickedElement } from "./pluginBridge";
import { ElementSelector, type ElementSelectorFilters, type ElementSelectorKind } from "./ui/ElementSelector";
import { useToastStore } from "./ui/toastStore";
import { uiConfirm } from "./ui/dialogs";

interface SelectRequest {
  kinds: ElementSelectorKind[];
  filters: ElementSelectorFilters;
  resolve: (picked: PickedElement | null) => void;
}

export function PluginBridgeHost() {
  const t = useT();
  const user = useAuthStore((state) => state.user);
  const openTab = useOpenTab();
  const [selectRequest, setSelectRequest] = useState<SelectRequest | null>(null);

  useEffect(() => {
    return initPluginBridge({
      session: () => {
        if (!user) {
          return null;
        }
        const session: BridgeSession = {
          user_id: user.id,
          username: user.username,
          display_name: user.display_name,
          is_admin: user.is_admin,
          perspective: user.perspective ?? "content",
          // Global permissions stay server-side: bundles check rights
          // through bundle.Host.Can, not in the iframe.
          permissions: [],
        };
        return session;
      },
      toast: (message, kind) => {
        useToastStore.getState().push(message, kind);
      },
      confirm: (message, options) => uiConfirm(message, options),
      refreshTrees: () => {
        // Same signal the SSE hub uses; every open tree reloads.
        window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
      },
      openElement: (kind, id) => {
        if (!["document", "asset", "object"].includes(kind)) {
          return;
        }
        openTab({ kind: kind as "document" | "asset" | "object", title: `${translate(`common.kind_${kind}`)} ${id}`, ref: id });
      },
      selectElement: (kinds, types) => {
        const allowed = kinds.filter((kind): kind is ElementSelectorKind =>
          (["document", "asset", "object"] as string[]).includes(kind),
        );
        return new Promise<PickedElement | null>((resolve) => {
          setSelectRequest({ kinds: allowed.length > 0 ? allowed : ["document", "asset", "object"], filters: { types }, resolve });
        });
      },
    });
  }, [user, openTab]);

  const closeSelector = useCallback(() => {
    setSelectRequest((request) => {
      request?.resolve(null);
      return null;
    });
  }, []);

  return (
    <>
      <ElementSelector
        open={selectRequest !== null}
        kinds={selectRequest?.kinds}
        filters={selectRequest?.filters}
        title={t("plugins.pick_target")}
        onClose={closeSelector}
        onPick={(kind, id, path) => {
          setSelectRequest((request) => {
            request?.resolve({ kind, id, path });
            return null;
          });
        }}
      />
    </>
  );
}
