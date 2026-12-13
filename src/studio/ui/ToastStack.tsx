// Global toast stack: renders every entry of the shared toast store
// (studio core, plugin bridge and studio SDK toasts all land here).
// Mounted once in the studio layout; fixed at the bottom-right of
// the viewport so alerts pop up from every view (errors stay 8 s,
// successes/info 4 s via the store) and can be dismissed by click.
import { Icon } from "./Icon";
import { useToastStore } from "./toastStore";

export function ToastStack() {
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
            aria-label="Close"
            onClick={() => dismiss(toast.id)}
          >
            <Icon name="close" aria-hidden className="studio-toast-close" />
          </button>
        </div>
      ))}
    </div>
  );
}
