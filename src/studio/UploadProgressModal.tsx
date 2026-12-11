// Upload progress modal for the asset drag & drop uploads. When every
// upload succeeded the modal closes itself shortly after the last file
// (errors stay visible until the user closes the modal).
import { useT } from "./i18n";
import { useEffect, useState } from "react";
import { Icon } from "./ui/Icon";
import { Modal } from "./ui/Modal";

interface UploadEntry {
  file: string;
  index: number;
  status: "pending" | "uploading" | "done" | "error";
  message?: string;
  // Sent fraction 0..1 while uploading (XHR progress events).
  progress?: number;
}

export function UploadProgressModal() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    const onStart = (event: Event) => {
      const detail = (event as CustomEvent<{ files: string[] }>).detail;
      setFinished(false);
      setEntries(detail.files.map((file, index) => ({ file, index, status: "pending" as const })));
      setOpen(true);
    };
    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<{ file: string; index?: number; status: "done" | "error" | "uploading"; message?: string; progress?: number }>).detail;
      // Prefer the index (duplicate filenames stay distinct), fall back
      // to the filename for older event senders.
      setEntries((current) =>
        current.map((entry) => {
          const match = entry.index === detail.index || (detail.index === undefined && entry.file === detail.file);
          if (!match) return entry;
          return {
            ...entry,
            status: detail.status,
            message: detail.message ?? entry.message,
            progress: detail.status === "done" ? 1 : (detail.progress ?? entry.progress ?? 0),
          };
        }),
      );
    };
    const onFinished = () => {
      setFinished(true);
    };
    window.addEventListener("tonkago:upload-start", onStart);
    window.addEventListener("tonkago:upload-progress", onProgress);
    window.addEventListener("tonkago:upload-finished", onFinished);
    return () => {
      window.removeEventListener("tonkago:upload-start", onStart);
      window.removeEventListener("tonkago:upload-progress", onProgress);
      window.removeEventListener("tonkago:upload-finished", onFinished);
    };
  }, []);

  // Auto-close once every upload is done and no errors need attention.
  useEffect(() => {
    if (!finished || entries.length === 0) {
      return;
    }
    const allDone = entries.every((entry) => entry.status === "done" || entry.status === "error");
    const hasError = entries.some((entry) => entry.status === "error");
    if (!allDone || hasError) {
      return;
    }
    const timer = window.setTimeout(() => {
      setOpen(false);
      setEntries([]);
      setFinished(false);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [entries, finished]);

  if (!open) {
    return null;
  }

  const doneCount = entries.filter((entry) => entry.status === "done" || entry.status === "error").length;
  const overall = entries.length > 0
    ? entries.reduce((sum, entry) => sum + (entry.status === "done" ? 1 : (entry.progress ?? 0)), 0) / entries.length
    : 0;

  return (
    <Modal title="Upload" className="upload-modal-content" closeDisabled={doneCount < entries.length} dismissOnBackdrop={false}
      onClose={() => { setOpen(false); setEntries([]); }} footer={
        <button type="button" disabled={doneCount < entries.length} onClick={() => { setOpen(false); setEntries([]); }}>
          {t("common.close")}
        </button>
      }>
        <p className="hint">
          {t("assets.upload_progress", { done: doneCount, total: entries.length })}
        </p>
        <div className="upload-overall">
          <div
            className="upload-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(overall * 100)}
            aria-label={t("assets.upload_progress", { done: doneCount, total: entries.length })}
          >
            <span className="upload-bar-fill" style={{ width: `${Math.round(overall * 100)}%` }} />
          </div>
          <span className="upload-percent">{Math.round(overall * 100)}%</span>
        </div>
        <ul className="upload-entry-list">
          {entries.map((entry) => (
            <li key={entry.index} className="upload-entry">
              <span className="upload-entry-head">
                {entry.status === "done" && <span className="upload-done" role="img" aria-label={t("assets.uploaded")}><Icon name="check" aria-hidden /></span>}
                {entry.status === "error" && <span className="upload-error" role="img" aria-label={t("common.error")}><Icon name="close" aria-hidden /></span>}
                {(entry.status === "pending" || entry.status === "uploading") && <span className="upload-pending" aria-hidden>…</span>}
                <span className="upload-entry-name">{entry.file}</span>
                {entry.status === "uploading" && (
                  <span className="upload-percent">{Math.round((entry.progress ?? 0) * 100)}%</span>
                )}
              </span>
              {(entry.status === "uploading" || entry.status === "pending") && (
                <span
                  className="upload-bar upload-bar-small"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round((entry.progress ?? 0) * 100)}
                >
                  <span
                    className={`upload-bar-fill${entry.status === "pending" ? " upload-bar-indeterminate" : ""}`}
                    style={entry.status === "uploading" ? { width: `${Math.round((entry.progress ?? 0) * 100)}%` } : undefined}
                  />
                </span>
              )}
              {entry.status === "error" && entry.message && (
                <span className="upload-entry-message upload-error">{entry.message}</span>
              )}
            </li>
          ))}
        </ul>
    </Modal>
  );
}
