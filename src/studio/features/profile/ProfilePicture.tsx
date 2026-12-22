// ProfilePicture: the own picture on the profile page. A chosen file is cut
// in the browser; the server draws it into a new image and stores it with
// the user, independent of the assets.
import { useRef, useState } from "react";

import * as endpoints from "../../../api/endpoints";
import type { User } from "../../../api/types";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { IMAGE_ACCEPT, ImageCropDialog } from "../../ui/ImageCropDialog";
import { StudioButton } from "../../ui/StudioButton";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { UserAvatar } from "../../ui/UserAvatar";

const SIZE = 512;

export function ProfilePicture({ user }: { user: User }) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const store = (avatar: string, message: string) => {
    useAuthStore.setState((state) => ({ user: state.user ? { ...state.user, avatar } : state.user }));
    useToastStore.getState().push(message, "success");
  };
  const upload = async (image: Blob) => {
    try {
      const result = await endpoints.setAvatar(image, useAuthStore.getState().csrfToken ?? "");
      setFile(null);
      store(result.avatar, t("profile.picture_saved"));
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };
  const remove = async () => {
    if (!await uiConfirm(t("profile.picture_remove_confirm"), { title: t("profile.picture"), confirmLabel: t("common.delete"), danger: true })) return;
    setBusy(true);
    try {
      await endpoints.deleteAvatar(useAuthStore.getState().csrfToken ?? "");
      store("", t("profile.picture_removed"));
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="profile-picture">
      <UserAvatar user={user} className="profile-avatar profile-avatar-lg" />
      <div className="profile-picture-actions">
        <StudioButton icon="add_a_photo" className="icon-button" disabled={busy} title={t("profile.picture_choose")} aria-label={t("profile.picture_choose")} onClick={() => inputRef.current?.click()} />
        {user.avatar && <StudioButton icon="delete" className="icon-button danger" disabled={busy} title={t("profile.picture_remove")} aria-label={t("profile.picture_remove")} onClick={() => void remove()} />}
      </div>
      <input ref={inputRef} type="file" accept={IMAGE_ACCEPT} hidden onChange={(event) => {
        setFile(event.target.files?.[0] ?? null);
        event.target.value = "";
      }} />
      {file && <ImageCropDialog file={file} title={t("profile.picture")} width={SIZE} height={SIZE} round applyLabel={t("common.save")} onApply={upload} onClose={() => setFile(null)} />}
    </div>
  );
}
