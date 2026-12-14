// Global toast stack: renders every entry of the shared toast store
// (studio core, plugin bridge and studio SDK toasts all land here).
// Mounted once in the studio layout. The stack docked fixed to the
// viewport (bottom-right, above the action footer, z-index above
// modal backdrops) so feedback stays visible in every context —
// inside editor modals included. (The former per-tab host anchoring
// could bury toasts inside scroll containers or behind backdrops.)
import { useT } from "../i18n";
import { Icon } from "./Icon";
import { useToastStore } from "./toastStore";

// findActiveToastHost picks the first toast host that is actually
// visible: every mounted document tab carries a host, but inactive
// tabs sit in [hidden] containers. Kept for callers that still mark
// hosts; the stack itself renders viewport-fixed (see above).
export function findActiveToastHost(root: ParentNode): HTMLElement | null {
  const candidates = root.querySelectorAll<HTMLElement>(
    '[data-studio-toast-host="active"], [data-studio-toast-active="true"]',
  );
  for (const candidate of Array.from(candidates)) {
    if (candidate.isConnected && !candidate.closest("[hidden]")) {
      return candidate;
    }
  }
  return null;
}

export function ToastStack() {
  const t = useT();
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="plugin-bridge-toasts studio-toast-stack" role={toasts.some((toast) => toast.kind === "error") ? "alert" : "status"} aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`plugin-bridge-toast toast-${toast.kind}`}
        >
          <button
            type="button"
            className="studio-toast-main"
            onClick={() => dismiss(toast.id)}
          >
            <span className="studio-toast-message">{toast.message}</span>
            {toast.detail && <span className="studio-toast-detail">{toast.detail}</span>}
          </button>
          <button
            type="button"
            className="studio-toast-dismiss"
            aria-label={t("common.close")}
            onClick={() => dismiss(toast.id)}
          >
            <Icon name="close" aria-hidden className="studio-toast-close" />
          </button>
        </div>
      ))}
    </div>
  );
}
