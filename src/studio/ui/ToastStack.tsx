// Global toast stack: renders every entry of the shared toast store
// (studio core, plugin bridge and studio SDK toasts all land here).
// Mounted once in the studio layout; toasts auto-dismiss via the
// store and can be closed by clicking them.
import { Icon } from "./Icon";
import { useToastStore } from "./toastStore";

export function ToastStack() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="plugin-bridge-toasts studio-toast-stack" role="status" aria-live="polite">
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
}
