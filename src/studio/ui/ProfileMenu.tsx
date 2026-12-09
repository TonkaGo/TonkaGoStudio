import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { apiJson } from "../../api/client";
import type { User } from "../../api/types";
import { useAuthStore } from "../auth/authStore";
import { messageOf } from "../shared/messages";

export function ProfileMenu({ user }: { user: User }) {
  const navigate = useNavigate();
  const logout = useAuthStore((state) => state.logout);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState(user.email);
  const [name, setName] = useState(user.display_name);
  const [language, setLanguage] = useState(user.language);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);

  const openProfile = () => {
    setEmail(user.email);
    setName(user.display_name);
    setLanguage(user.language);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmation("");
    setError("");
    setNotice("");
    setOpen(false);
    setEditing(true);
  };

  const saveProfile = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await apiJson<User>("/auth/me", {
        method: "PUT",
        body: JSON.stringify({ email, display_name: name, language }),
      }, csrfToken ?? "");
      useAuthStore.setState({ user: updated });
      setNotice("Profil gespeichert.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    if (newPassword !== confirmation) {
      setError("Die neuen Passwörter stimmen nicht überein.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await apiJson<{ csrf_token: string }>("/auth/me/password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      }, csrfToken ?? "");
      useAuthStore.setState({ csrfToken: response.csrf_token });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      setNotice("Passwort geändert.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    setError("");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="studio-profile" ref={menuRef}>
      <button type="button" className="studio-profile-button" aria-label="Profil" aria-expanded={open}
        onClick={() => setOpen(!open)} title="Profil">
        {user.display_name.trim().charAt(0).toUpperCase() || user.username.charAt(0).toUpperCase()}
      </button>
      {open && (
        <div className="studio-profile-menu">
          <strong>{user.display_name}</strong>
          <small>{user.username}</small>
          <button type="button" onClick={openProfile}>Profil bearbeiten</button>
          <button type="button" disabled={busy} onClick={() => void signOut()}>Abmelden</button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      {editing && (
        <div className="modal-backdrop" onClick={() => !busy && setEditing(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Mein Profil" onClick={(event) => event.stopPropagation()}>
            <h3>Mein Profil</h3>
            <label className="field"><span>Benutzername</span><input value={user.username} disabled /></label>
            <label className="field"><span>Anzeigename</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="field"><span>E-Mail</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="field"><span>Sprache</span><input value={language} onChange={(event) => setLanguage(event.target.value)} /></label>
            <button type="button" disabled={busy} onClick={() => void saveProfile()}>Profil speichern</button>
            <h3>Passwort ändern</h3>
            <label className="field"><span>Aktuelles Passwort</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
            <label className="field"><span>Neues Passwort</span><input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
            <label className="field"><span>Neues Passwort wiederholen</span><input type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
            <button type="button" disabled={busy || !currentPassword || !newPassword || !confirmation} onClick={() => void changePassword()}>Passwort ändern</button>
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            <div className="modal-actions"><button type="button" disabled={busy} onClick={() => setEditing(false)}>Schließen</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
