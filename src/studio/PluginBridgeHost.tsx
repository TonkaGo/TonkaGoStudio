// Plugin bridge host: the studio side of the bundle iframe bridge
// (ARCHITECTURE.md §Erweiterbarkeit). Renders bridge toasts and the
// element selector for plugin requests; mounted once in the layout.
import { useCallback, useEffect, useState } from "react";

import { useAuthStore } from "./auth/authStore";
import { useOpenTab } from "./workspace/tabRoutes";
import { initPluginBridge, type BridgeSession, type PickedElement } from "./pluginBridge";
import { ElementSelector, type ElementSelectorKind } from "./ui/ElementSelector";

interface BridgeToast {
  id: number;
  message: string;
  kind: string;
}

interface SelectRequest {
  kinds: ElementSelectorKind[];
  resolve: (picked: PickedElement | null) => void;
}

export function PluginBridgeHost() {
  const user = useAuthStore((state) => state.user);
  const openTab = useOpenTab();
  const [toasts, setToasts] = useState<BridgeToast[]>([]);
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
        const id = Date.now() + Math.random();
        setToasts((current) => [...current, { id, message, kind }]);
        window.setTimeout(() => {
          setToasts((current) => current.filter((toast) => toast.id !== id));
        }, 4000);
      },
      refreshTrees: () => {
        // Same signal the SSE hub uses; every open tree reloads.
        window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
      },
      openElement: (kind, id) => {
        if (!["document", "asset", "object"].includes(kind)) {
          return;
        }
        const titles: Record<string, string> = { document: "Seite", asset: "Asset", object: "Objekt" };
        openTab({ kind: kind as "document" | "asset" | "object", title: `${titles[kind]} ${id}`, ref: id });
      },
      selectElement: (kinds) => {
        const allowed = kinds.filter((kind): kind is ElementSelectorKind =>
          (["document", "asset", "object"] as string[]).includes(kind),
        );
        return new Promise<PickedElement | null>((resolve) => {
          setSelectRequest({ kinds: allowed.length > 0 ? allowed : ["document", "asset", "object"], resolve });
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
      {toasts.length > 0 && (
        <div className="plugin-bridge-toasts" role="status">
          {toasts.map((toast) => (
            <div key={toast.id} className={`plugin-bridge-toast toast-${toast.kind}`}>
              {toast.message}
            </div>
          ))}
        </div>
      )}
      <ElementSelector
        open={selectRequest !== null}
        kinds={selectRequest?.kinds}
        title="Ziel für das Bundle auswählen"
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
