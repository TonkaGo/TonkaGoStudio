// Upload progress modal for the asset drag & drop uploads. State
// lives in the shared upload store (tree/uploadStore), so closing
// the modal only minimizes it: the upload keeps running in the
// background with its progress shown in the asset navigation panel
// and a completion toast. When every upload succeeded the modal
// closes itself shortly after the last file (errors stay visible
// until the user closes them).
import { useT } from "./i18n";
import { useEffect } from "react";
import { Icon } from "./ui/Icon";
import { Modal } from "./ui/Modal";
import { useUploadStore, type UploadProgressDetail } from "./tree/uploadStore";
import { StudioButton } from "./ui/StudioButton";

export function UploadProgressModal() {
  const t = useT();
  const entries = useUploadStore((state) => state.entries);
  const finished = useUploadStore((state) => state.finished);
  const dialogOpen = useUploadStore((state) => state.dialogOpen);
  const start = useUploadStore((state) => state.start);
  const progress = useUploadStore((state) => state.progress);
  const finish = useUploadStore((state) => state.finish);
  const cancel = useUploadStore((state) => state.cancel);
  const setDialogOpen = useUploadStore((state) => state.setDialogOpen);
  const dismiss = useUploadStore((state) => state.dismiss);

  useEffect(() => {
    const onStart = (event: Event) => {
      const detail = (event as CustomEvent<{ files: string[] }>).detail;
      start(detail.files);
    };
    const onProgress = (event: Event) => {
      progress((event as CustomEvent<UploadProgressDetail>).detail);
    };
    const onFinished = (event: Event) => {
      const detail = (event as CustomEvent<{ cancelled?: boolean }>).detail;
      finish(detail?.cancelled ?? false);
    };
    window.addEventListener("tonkago:upload-start", onStart);
    window.addEventListener("tonkago:upload-progress", onProgress);
    window.addEventListener("tonkago:upload-finished", onFinished);
    return () => {
      window.removeEventListener("tonkago:upload-start", onStart);
      window.removeEventListener("tonkago:upload-progress", onProgress);
      window.removeEventListener("tonkago:upload-finished", onFinished);
    };
  }, [start, progress, finish]);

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
    const timer = window.setTimeout(() => dismiss(), 1200);
    return () => window.clearTimeout(timer);
  }, [entries, finished, dismiss]);

  if (!dialogOpen) {
    return null;
  }

  const doneCount = entries.filter((entry) => entry.status === "done" || entry.status === "error").length;
  const overall = entries.length > 0
    ? entries.reduce((sum, entry) => sum + (entry.status === "done" ? 1 : (entry.progress ?? 0)), 0) / entries.length
    : 0;

  return (
    <Modal title="Upload" className="upload-modal-content"
      onClose={() => setDialogOpen(false)} footer={
        <>
          {!finished && (
            <StudioButton onClick={cancel}>{t("common.cancel")}</StudioButton>
          )}
          <StudioButton onClick={() => (finished ? dismiss() : setDialogOpen(false))}>
            {finished ? t("common.close") : t("assets.upload_background_close")}
          </StudioButton>
        </>
      }>
        <p className="hint">
          {t("assets.upload_progress", { done: doneCount, total: entries.length })}
        </p>
        {!finished && (
          <p className="hint upload-background-hint">
            <Icon name="info" aria-hidden /> <span>{t("assets.upload_background_hint")}</span>
          </p>
        )}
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
