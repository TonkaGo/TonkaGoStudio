// ErrorLogPanel: the small persistent log of studio failures.
// The bell in the layout opens it; entries come from the error log
// store (every error toast lands here). Clear empties the session log.
import { useT } from "../i18n";

import { useErrorLogStore } from "./errorLogStore";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ErrorLogPanel({ open, onClose }: Props) {
  const t = useT();
  const entries = useErrorLogStore((state) => state.entries);
  const clear = useErrorLogStore((state) => state.clear);

  if (!open) {
    return null;
  }

  return (
    <Modal
      onClose={onClose}
      title={t("errors.log_title")}
      className="error-log-panel"
      footer={
        <>
          <button type="button" onClick={clear} disabled={entries.length === 0}>
            {t("errors.log_clear")}
          </button>
          <button type="button" className="primary" onClick={onClose}>
            {t("common.close")}
          </button>
        </>
      }
    >
      {entries.length === 0 ? (
        <p className="hint">{t("errors.log_empty")}</p>
      ) : (
        <ul className="error-log-list">
          {entries.map((entry) => (
            <li key={entry.id} className="error-log-entry">
              <span className="error-log-time">{new Date(entry.at).toLocaleTimeString("de-DE")}</span>
              <span className="error-log-message">
                <strong>{entry.message}</strong>
                {entry.detail && <span className="error-log-detail">{entry.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">
        <Icon name="info" aria-hidden /> {t("errors.log_hint")}
      </p>
    </Modal>
  );
}
