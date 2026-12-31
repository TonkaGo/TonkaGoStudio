// Shared asset actions for the tree context menus and the asset
// grid: upload a new version (replace the file content), clear the
// generated preview images, and share the asset via notifications.
// All feedback runs over the global toast/alert channels.
import { useState } from "react";

import { t } from "../i18n";
import {
  clearAssetThumbnails,
  listAssetChildren,
  replaceAsset,
  shareAsset,
  type Asset,
} from "../../api/assets";
import { useAuthStore } from "../auth/authStore";
import { Modal } from "../ui/Modal";
import { uiAlert } from "../ui/dialogs";
import { useToastStore } from "../ui/toastStore";
import { messageOf } from "./messages";
import { StudioTextarea } from "../ui/StudioFormElements";
import { StudioButton } from "../ui/StudioButton";

// pickAndReplaceAsset opens a single-file picker and uploads the
// chosen file as a new version of the asset. Resolves true after a
// successful replacement (callers refresh their lists then).
export async function pickAndReplaceAsset(asset: Pick<Asset, "id" | "type">): Promise<boolean> {
  const csrfToken = useAuthStore.getState().csrfToken ?? "";
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.style.display = "none";
    input.accept = asset.type === "image" ? "image/*" : asset.type === "video" ? "video/*" : "*/*";
    input.addEventListener("change", () => {
      const picked = input.files?.[0] ?? null;
      input.remove();
      resolve(picked);
    }, { once: true });
    document.body.appendChild(input);
    input.click();
  });
  if (!file) {
    return false;
  }

  try {
    await replaceAsset(csrfToken, asset.id, file);
    useToastStore.getState().push(t("assets.version_uploaded"), "success");
    return true;
  } catch (err) {
    void uiAlert(messageOf(err), { title: t("common.error") });
    return false;
  }
}

// clearAssetThumbnailsWithFeedback deletes the generated previews
// of one asset (they regenerate on the next request).
export async function clearAssetThumbnailsWithFeedback(csrfToken: string, id: number): Promise<boolean> {
  try {
    await clearAssetThumbnails(csrfToken, id);
    useToastStore.getState().push(t("assets.thumbnails_cleared"), "success");
    return true;
  } catch (err) {
    void uiAlert(messageOf(err), { title: t("common.error") });
    return false;
  }
}

// ShareAssetDialog sends the asset link to the named users as inbox
// notifications (usernames comma-separated, optional message).
export function ShareAssetDialog({
  asset,
  onClose,
}: {
  asset: Pick<Asset, "id" | "filename" | "path">;
  onClose: () => void;
}) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [usernames, setUsernames] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const names = [...new Set(usernames.split(/[\s,;]+/).map((name) => name.trim()).filter(Boolean))];
    if (names.length === 0) {
      setError(t("assets.share_recipients_hint"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await shareAsset(csrfToken ?? "", asset.id, names, message.trim());
      const detail = result.missing.length > 0 ? result.missing.join(", ") : undefined;
      useToastStore.getState().push(
        t("assets.share_sent", { count: result.sent }),
        result.sent > 0 ? "success" : "error",
        detail,
      );
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t("assets.share_via_notification")}
      onClose={onClose}
      dismissOnBackdrop={false}
      closeDisabled={busy}
      className="modal-form"
      footer={
        <>
          <StudioButton disabled={busy} onClick={onClose}>{t("common.cancel")}</StudioButton>
          <StudioButton variant="primary" disabled={busy} onClick={() => void send()}>{t("assets.share_send")}</StudioButton>
        </>
      }
    >
      <p className="hint">{asset.path}</p>
      <label className="field">
        <span>{t("assets.share_recipients_hint")}</span>
        <StudioTextarea value={usernames} onChange={(event) => setUsernames(event.target.value)} rows={3} />
      </label>
      <label className="field">
        <span>{t("assets.share_message")}</span>
        <StudioTextarea value={message} onChange={(event) => setMessage(event.target.value)} rows={3} />
      </label>
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

// assetDeleteMessage is the question before deleting; for a folder it names
// the number of elements inside.
export async function assetDeleteMessage(asset: Asset): Promise<string> {
  let message = t("tree.delete_confirm", { path: asset.path });
  if (asset.type === "folder") {
    try {
      const children = await listAssetChildren(asset.id);
      if (children.length > 0) {
        message =
          t("tree.delete_confirm_with_children", { path: asset.path }) +
          "\n" +
          (children.length === 1 ? t("tree.delete_children_one") : t("tree.delete_children_many", { count: children.length }));
      }
    } catch {
      // Keep the plain confirmation when the child list cannot load.
    }
  }
  return message;
}
