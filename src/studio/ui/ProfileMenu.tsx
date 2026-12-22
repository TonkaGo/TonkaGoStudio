// ProfileMenu: the avatar at the bottom of the rail and its popover —
// identity header (avatar, name, account, role) and the account
// actions. "Mein Profil" opens the profile as a workspace tab
// (features/profile/ProfilePage), like every other studio page.
import { useApplyStudioTheme, useStudioTheme } from "./useStudioTheme";
import { useMenuNavigation } from "./useMenuNavigation";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import type { User } from "../../api/types";
import { useAuthStore } from "../auth/authStore";
import { profileInitial } from "../features/profile/profileInitial";
import { useT } from "../i18n";
import { messageOf } from "../shared/messages";
import { useOpenTab } from "../workspace/tabRoutes";
import { Icon } from "./Icon";
import { pushErrorToast } from "./toastStore";

export function ProfileMenu({ user }: { user: User }) {
  const t = useT();
  const navigate = useNavigate();
  const openTab = useOpenTab();
  const logout = useAuthStore((state) => state.logout);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { dark, setDark } = useStudioTheme(user.id);
  useApplyStudioTheme(user.id);
  useMenuNavigation(menuRef, open, () => setOpen(false));

  const openProfile = () => {
    setOpen(false);
    openTab({ kind: "profile", ref: 0, title: t("profile.modal_title") });
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="studio-profile" ref={menuRef}>
      <button
        type="button"
        className={`studio-profile-button${open ? " is-open" : ""}`}
        aria-label={t("profile.title")}
        aria-haspopup="menu"
        aria-expanded={open}
        title={user.display_name || user.username}
        onClick={() => setOpen(!open)}
      >
        {profileInitial(user)}
      </button>
      {open && (
        <div className="studio-profile-menu" role="menu">
          <div className="studio-profile-head">
            <span className="profile-avatar" aria-hidden="true">{profileInitial(user)}</span>
            <div>
              <strong>{user.display_name || user.username}</strong>
              <small>{user.email || `@${user.username}`}</small>
            </div>
          </div>
          {user.is_admin && (
            <span className="studio-profile-role"><Icon name="shield_person" aria-hidden /> {t("profile.role_admin")}</span>
          )}
          <div className="studio-profile-items">
            <button type="button" role="menuitem" onClick={openProfile}>
              <Icon name="account_circle" aria-hidden /> {t("profile.modal_title")}
            </button>
            <button type="button" role="menuitem" onClick={() => { setDark(!dark); setOpen(false); }}>
              <Icon name={dark ? "light_mode" : "dark_mode"} aria-hidden />
              {t(dark ? "profile.light_mode" : "profile.dark_mode")}
            </button>
            <button type="button" role="menuitem" className="is-danger" disabled={busy} onClick={() => void signOut()}>
              <Icon name="logout" aria-hidden /> {t("profile.logout")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
