// Notification bell of the studio header: unread count + inbox panel
// (editor-style system notifications).
import { useT } from "../i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch, apiJson } from "../../api/client";
import { useAuthStore } from "../auth/authStore";
import { messageOf } from "../shared/messages";
import { pushErrorToast } from "./toastStore";
import { Icon } from "./Icon";

// NotificationRow is one inbox entry.
interface NotificationRow {
  id: number;
  title: string;
  body: string;
  kind: string;
  read_at: string | null;
  created_at: string;
}

// NotificationBell shows the unread badge and toggles the inbox panel.
export function NotificationBell() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [entries, setEntries] = useState<NotificationRow[]>([]);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(() => {
    apiJson<{ unread: number }>("/notifications/unread")
      .then((body) => setUnread(body.unread))
      .catch(() => setUnread(0));
    if (open) {
      apiJson<NotificationRow[]>("/notifications")
        .then((rows) => setEntries(rows ?? []))
        .catch(() => setEntries([]));
    }
  }, [open]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const markRead = async (id: number) => {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: "POST" }, csrfToken ?? "");
      refresh();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const remove = async (id: number) => {
    try {
      await apiFetch(`/notifications/${id}`, { method: "DELETE" }, csrfToken ?? "");
      refresh();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  // Without unread messages the bell stays hidden (unless its panel is open).
  if (unread === 0 && !open) return null;

  return (
    <div className="notification-bell" ref={panelRef}>
      <button
        type="button"
        className="bell-button"
        title={t("notifications.title")}
        onClick={() => setOpen(!open)}
      >
        <Icon name="notifications" />
        {unread > 0 && <span className="bell-badge">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="notification-panel">
          <h4>{t("notifications.title")}</h4>
          {entries.length === 0 && <p className="hint">{t("notifications.none")}</p>}
          <ul>
            {entries.map((entry) => (
              <li key={entry.id} className={entry.read_at ? "notification-read" : "notification-unread"}>
                <div className="notification-body">
                  <strong>{entry.title}</strong>
                  {entry.body && <span>{entry.body}</span>}
                  <time>{new Date(entry.created_at).toLocaleString()}</time>
                </div>
                <div className="notification-actions">
                  {!entry.read_at && (
                    <button type="button" title={t("notifications.mark_read")} onClick={() => void markRead(entry.id)}>
                      <Icon name="check" />
                    </button>
                  )}
                  <button type="button" title={t("common.remove")} onClick={() => void remove(entry.id)}>
                    <Icon name="close" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
