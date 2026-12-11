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
  status: "pending" | "done" | "error";
  message?: string;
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
      const detail = (event as CustomEvent<{ file: string; index?: number; status: "done" | "error"; message?: string }>).detail;
      // Prefer the index (duplicate filenames stay distinct), fall back
      // to the filename for older event senders.
      setEntries((current) =>
        current.map((entry) =>
          entry.index === detail.index || (detail.index === undefined && entry.file === detail.file)
            ? { ...entry, status: detail.status, message: detail.message }
            : entry,
        ),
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
    const allDone = entries.every((entry) => entry.status !== "pending");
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

  const doneCount = entries.filter((entry) => entry.status !== "pending").length;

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
        <ul>
          {entries.map((entry) => (
            <li key={entry.index}>
              {entry.status === "done" && <span className="upload-done" role="img" aria-label={t("assets.uploaded")}><Icon name="check" aria-hidden /></span>}
              {entry.status === "error" && <span className="upload-error" role="img" aria-label={t("common.error")}><Icon name="close" aria-hidden /></span>}
              {entry.status === "pending" && <span className="upload-pending">…</span>}
              {" "}
              {entry.file}
              {entry.message && <span className="upload-error"> — {entry.message}</span>}
            </li>
          ))}
        </ul>
    </Modal>
  );
}
