// Compact upload status in the asset navigation: shows the overall
// progress and the files that are not done yet (uploading, pending,
// failed) while an upload runs in the background, so the studio
// stays usable. The full list lives in the progress modal, which
// the panel can reopen; finishing pops a toast from the store.
import { useT } from "../i18n";
import { Icon } from "../ui/Icon";
import { useUploadStore } from "./uploadStore";
import { StudioButton } from "../ui/StudioButton";

export function UploadPanel() {
  const t = useT();
  const entries = useUploadStore((state) => state.entries);
  const active = useUploadStore((state) => state.active);
  const dialogOpen = useUploadStore((state) => state.dialogOpen);
  const cancel = useUploadStore((state) => state.cancel);
  const dismiss = useUploadStore((state) => state.dismiss);
  const setDialogOpen = useUploadStore((state) => state.setDialogOpen);

  if (entries.length === 0) {
    return null;
  }
  const doneCount = entries.filter((entry) => entry.status === "done" || entry.status === "error").length;
  const overall = entries.reduce(
    (sum, entry) => sum + (entry.status === "done" ? 1 : (entry.progress ?? 0)),
    0,
  ) / entries.length;
  const openEntries = entries.filter((entry) => entry.status !== "done");

  return (
    <div className="upload-panel">
      <div className="upload-panel-head">
        <Icon name="upload" aria-hidden />
        <span className="upload-panel-title">{t("assets.upload_progress", { done: doneCount, total: entries.length })}</span>
        {active && (
          <StudioButton onClick={cancel}>{t("common.cancel")}</StudioButton>
        )}
        {!dialogOpen && (
          <button type="button" onClick={() => setDialogOpen(true)} aria-label={t("assets.upload_progress", { done: doneCount, total: entries.length })}>
            <Icon name="open_in_new" aria-hidden />
          </button>
        )}
        {!active && (
          <button type="button" onClick={dismiss} aria-label={t("common.close")}>
            <Icon name="close" aria-hidden />
          </button>
        )}
      </div>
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
      {openEntries.length > 0 && (
        <ul className="upload-panel-list">
          {openEntries.map((entry) => (
            <li key={entry.index} className="upload-entry">
              <span className="upload-entry-head">
                {entry.status === "error" && <span className="upload-error" role="img" aria-label={t("common.error")}><Icon name="close" aria-hidden /></span>}
                {(entry.status === "pending" || entry.status === "uploading") && <span className="upload-pending" aria-hidden>…</span>}
                <span className="upload-entry-name">{entry.file}</span>
                {entry.status === "uploading" && (
                  <span className="upload-percent">{Math.round((entry.progress ?? 0) * 100)}%</span>
                )}
              </span>
              {entry.status === "error" && entry.message && (
                <span className="upload-entry-message upload-error">{entry.message}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
