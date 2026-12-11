// Global toast stack: renders every entry of the shared toast store
// (studio core, plugin bridge and studio SDK toasts all land here).
// Mounted once in the studio layout; toasts auto-dismiss via the
// store and can be closed by clicking them. When a document editor
// is active, the stack portals into its edit area so it docks in the
// editor's lower corner (following the collapsible settings sidebar)
// instead of covering the action footer.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { Icon } from "./Icon";
import { useToastStore } from "./toastStore";

export function ToastStack() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);
  const [host, setHost] = useState<HTMLElement | null>(null);

  // Follow the active editor anchor: the document editor marks its
  // edit area while its edit panel is visible.
  useEffect(() => {
    const findHost = () =>
      setHost(document.querySelector<HTMLElement>("[data-studio-toast-active=\"true\"]"));
    findHost();
    const observer = new MutationObserver(findHost);
    observer.observe(document.body, { attributes: true, subtree: true, childList: true });
    return () => observer.disconnect();
  }, []);

  if (toasts.length === 0) {
    return null;
  }

  const stack = (
    <div className={`plugin-bridge-toasts studio-toast-stack${host ? " studio-toast-stack-anchored" : ""}`} role="status" aria-live="polite">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          className={`plugin-bridge-toast toast-${toast.kind}`}
          onClick={() => dismiss(toast.id)}
        >
          <span className="studio-toast-message">{toast.message}</span>
          <Icon name="close" aria-hidden className="studio-toast-close" />
        </button>
      ))}
    </div>
  );

  return host ? createPortal(stack, host) : stack;
}
