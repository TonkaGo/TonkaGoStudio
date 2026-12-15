import { STUDIO_LANGUAGES, useT } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import * as endpoints from "../../api/endpoints";
import { apiJson } from "../../api/client";
import type { PasskeyInfo, User } from "../../api/types";
import { PasswordInput } from "../auth/PasswordInput";
import { PasswordStrengthMeter } from "../auth/PasswordStrengthMeter";
import { passkeysSupported, registerPasskey } from "../auth/passkey";
import { useAuthStore } from "../auth/authStore";
import { useTabsStore } from "../workspace/tabsStore";
import { messageOf } from "../shared/messages";
import { Modal } from "./Modal";
import { useToastStore } from "./toastStore";
import { LanguagePicker } from "./LanguagePicker";

export function ProfileMenu({ user }: { user: User }) {
  const t = useT();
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
  const [passkeys, setPasskeys] = useState<PasskeyInfo[] | null>(null);
  const [twofaEmail, setTwofaEmail] = useState(user.twofa_email_enabled ?? false);
  const [persistTabs, setPersistTabs] = useState(user.persist_tabs ?? true);
  const [passwordPolicy, setPasswordPolicy] = useState<import("../../api/types").LoginOptions["password_policy"] | null>(null);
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
    setTwofaEmail(user.twofa_email_enabled ?? false);
    setPersistTabs(user.persist_tabs ?? true);
    setPasskeys(null);
    setOpen(false);
    setEditing(true);
    void endpoints.listPasskeys()
      .then((result) => {
        setPasskeys(result.passkeys);
        setTwofaEmail(result.twofa_email);
      })
      .catch(() => setPasskeys([]));
    void endpoints.loginOptions()
      .then((options) => setPasswordPolicy(options.password_policy))
      .catch(() => setPasswordPolicy(null));
  };

  const addPasskey = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await registerPasskey(csrfToken ?? "", t("profile.passkey_default_name"));
      const result = await endpoints.listPasskeys();
      setPasskeys(result.passkeys);
      setNotice(t("profile.passkey_added"));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const removePasskey = async (id: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await endpoints.deletePasskey(id, csrfToken ?? "");
      setPasskeys((keys) => (keys ?? []).filter((key) => key.id !== id));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleTwofaEmail = async () => {
    const next = !twofaEmail;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await endpoints.setEmailTwoFA(next, csrfToken ?? "");
      setTwofaEmail(next);
      useAuthStore.setState((state) => ({
        user: state.user ? { ...state.user, twofa_email_enabled: next } : state.user,
      }));
      setNotice(next ? t("profile.twofa_on") : t("profile.twofa_off"));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const togglePersistTabs = async () => {
    const next = !persistTabs;
    setBusy(true);
    setError("");
    setNotice("");
    // Stop debounced workspace saves first so they cannot flip the
    // stored switch back on while the disabling request runs.
    useTabsStore.getState().setPersistEnabled(next);
    try {
      const state = useTabsStore.getState();
      const tabs = next
        ? state.tabs.filter((tab) => tab.kind !== "dashboard").map((tab) => ({ kind: tab.kind, ref: tab.ref, title: tab.title }))
        : [];
      await apiJson("/auth/me/tabs", {
        method: "PUT",
        body: JSON.stringify({ tabs, active: next ? state.activeKey : null, persist_tabs: next }),
      }, csrfToken ?? "");
      setPersistTabs(next);
      useAuthStore.setState((current) => ({
        user: current.user ? { ...current.user, persist_tabs: next, open_tabs: tabs } : current.user,
        persistTabs: next,
      }));
      setNotice(next ? t("profile.persist_tabs_on") : t("profile.persist_tabs_off"));
    } catch (err) {
      useTabsStore.getState().setPersistEnabled(!next);
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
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
      // Success closes the modal; the toast carries the feedback
      // (errors keep the modal open with the inline message below).
      setEditing(false);
      useToastStore.getState().push(t("profile.saved"), "success");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    if (newPassword !== confirmation) {
      setError(t("profile.password_mismatch"));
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
      setNotice(t("profile.password_changed"));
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
      <button type="button" className="studio-profile-button" aria-label={t("profile.title")} aria-expanded={open}
        onClick={() => setOpen(!open)} title={t("profile.title")}>
        {user.display_name.trim().charAt(0).toUpperCase() || user.username.charAt(0).toUpperCase()}
      </button>
      {open && (
        <div className="studio-profile-menu">
          <strong>{user.display_name}</strong>
          <small>{user.username}</small>
          <button type="button" onClick={openProfile}>{t("profile.edit")}</button>
          <button type="button" disabled={busy} onClick={() => void signOut()}>{t("profile.logout")}</button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      {editing && (
        <Modal title={t("profile.modal_title")} onClose={() => setEditing(false)} closeDisabled={busy} className="modal-form" footer={
          <>
            <button type="button" disabled={busy} onClick={() => void saveProfile()}>{t("profile.save")}</button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)}>{t("common.close")}</button>
          </>
        }>
            <label className="field"><span>{t("profile.username")}</span><input value={user.username} disabled /></label>
            <label className="field"><span>{t("profile.display_name")}</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="field"><span>{t("profile.email")}</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="field"><span>{t("profile.language")}</span>
              <LanguagePicker
                value={language}
                onChange={setLanguage}
                languages={STUDIO_LANGUAGES.map((item) => ({
                  code: item.code,
                  name: item.name,
                  is_default: false,
                  active: true,
                  fallbacks: [],
                  is_mandatory: false,
                }))}
                presets={[]}
                filterable={false}
                ariaLabel={t("profile.language")}
              />
            </label>
            <h3>{t("profile.change_password")}</h3>
            <label className="field"><span>{t("profile.current_password")}</span><PasswordInput autoComplete="current-password" value={currentPassword} onChange={setCurrentPassword} /></label>
            <label className="field"><span>{t("profile.new_password")}</span><PasswordInput autoComplete="new-password" value={newPassword} onChange={setNewPassword} /></label>
            <PasswordStrengthMeter password={newPassword} policy={passwordPolicy} username={user.username} email={email} />
            <label className="field"><span>{t("profile.repeat_password")}</span><PasswordInput autoComplete="new-password" value={confirmation} onChange={setConfirmation} /></label>
            <button type="button" disabled={busy || !currentPassword || !newPassword || !confirmation} onClick={() => void changePassword()}>{t("profile.change_password")}</button>
            <p className="hint">{t("profile.password_policy_hint")}</p>
            <h3>{t("profile.security_title")}</h3>
            <label className="field">
              <span>{t("profile.twofa_email")}</span>
              <input type="checkbox" checked={twofaEmail} disabled={busy} onChange={() => void toggleTwofaEmail()} />
            </label>
            <p className="hint">{t("profile.twofa_email_hint")}</p>
            <label className="field">
              <span>{t("profile.persist_tabs")}</span>
              <input type="checkbox" checked={persistTabs} disabled={busy} onChange={() => void togglePersistTabs()} />
            </label>
            <p className="hint">{t("profile.persist_tabs_hint")}</p>
            {passkeysSupported() && (
              <>
                <h4>{t("profile.passkeys_title")}</h4>
                {passkeys === null && <p className="hint">{t("common.loading")}</p>}
                {passkeys !== null && passkeys.length === 0 && <p className="hint">{t("profile.passkeys_empty")}</p>}
                {passkeys?.map((key) => (
                  <div key={key.id} className="passkey-row">
                    <span>{key.name || t("profile.passkey_default_name")}</span>
                    <button type="button" disabled={busy} onClick={() => void removePasskey(key.id)}>{t("common.delete")}</button>
                  </div>
                ))}
                <button type="button" disabled={busy} onClick={() => void addPasskey()}>{t("profile.add_passkey")}</button>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
        </Modal>
      )}
    </div>
  );
}
