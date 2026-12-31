// ProfilePage ("Mein Profil"): the own account as a workspace tab in
// the shared page frame — identity card on top, then cards for
// personal data (saved via the action footer / Ctrl+S), password,
// second factor + passkeys and workspace preferences. Feedback runs
// through toasts like on every other page.
import { StudioButton } from "../../ui/StudioButton";
import { useEffect, useState } from "react";

import * as endpoints from "../../../api/endpoints";
import { apiJson } from "../../../api/client";
import type { LoginOptions, PasskeyInfo, User } from "../../../api/types";
import { PasswordInput } from "../../auth/PasswordInput";
import { PasswordStrengthMeter } from "../../auth/PasswordStrengthMeter";
import { passkeysSupported, registerPasskey } from "../../auth/passkey";
import { useAuthStore } from "../../auth/authStore";
import { ReauthCancelled, withReauth } from "../../auth/reauth";
import { STUDIO_LANGUAGES, useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { Icon } from "../../ui/Icon";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { StudioInput, StudioSwitch } from "../../ui/StudioFormElements";
import { uiConfirm, uiPrompt } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { useStudioTheme } from "../../ui/useStudioTheme";
import { useTabsStore } from "../../workspace/tabsStore";
import { ProfilePicture } from "./ProfilePicture";
import { StylePicker } from "./StylePicker";

const TAB_KEY = "profile:0";

export function ProfilePage() {
  const t = useT();
  const user = useAuthStore((state) => state.user);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [email, setEmail] = useState(user?.email ?? "");
  const [name, setName] = useState(user?.display_name ?? "");
  const [language, setLanguage] = useState(user?.language ?? "de");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyInfo[] | null>(null);
  const [twofaEmail, setTwofaEmail] = useState(user?.twofa_email_enabled ?? false);
  const [persistTabs, setPersistTabs] = useState(user?.persist_tabs ?? true);
  const { dark, style, setDark, setStyle } = useStudioTheme(user?.id ?? 0);
  const [passwordPolicy, setPasswordPolicy] = useState<LoginOptions["password_policy"] | null>(null);

  const dirty = !!user && (email !== user.email || name !== user.display_name || language !== user.language);

  useEffect(() => {
    useTabsStore.getState().setDirty(TAB_KEY, dirty);
  }, [dirty]);

  useEffect(() => {
    void endpoints.listPasskeys()
      .then((result) => {
        setPasskeys(result.passkeys);
        setTwofaEmail(result.twofa_email);
      })
      .catch(() => setPasskeys([]));
    void endpoints.loginOptions()
      .then((options) => setPasswordPolicy(options.password_policy))
      .catch(() => setPasswordPolicy(null));
  }, []);

  const success = (message: string) => useToastStore.getState().push(message, "success");
  // A cancelled password confirmation is no error worth a toast.
  const reportError = (err: unknown) => {
    if (!(err instanceof ReauthCancelled)) pushErrorToast(messageOf(err));
  };

  const saveProfile = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      // Changing the email needs a recent login (step-up via withReauth).
      const updated = await withReauth(() => apiJson<User>("/auth/me", {
        method: "PUT",
        body: JSON.stringify({ email, display_name: name, language }),
      }, useAuthStore.getState().csrfToken ?? ""));
      useAuthStore.setState({ user: updated });
      success(t("profile.saved"));
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  // Ctrl+S saves the personal data, like every editor of the studio.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveProfile();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const discard = () => {
    if (!user) return;
    setEmail(user.email);
    setName(user.display_name);
    setLanguage(user.language);
  };

  const changePassword = async () => {
    if (newPassword !== confirmation) {
      pushErrorToast(t("profile.password_mismatch"));
      return;
    }
    setBusy(true);
    try {
      const response = await apiJson<{ csrf_token: string }>("/auth/me/password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      }, csrfToken ?? "");
      useAuthStore.setState({ csrfToken: response.csrf_token });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      success(t("profile.password_changed"));
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  const toggleTwofaEmail = async (next: boolean) => {
    // Takes effect immediately (no footer save): enabling asks first,
    // so a stray click cannot switch the next login to email codes.
    if (next && !await uiConfirm(t("profile.twofa_enable_confirm", { email: user?.email ?? "" }), {
      title: t("profile.twofa_email"),
      confirmLabel: t("profile.twofa_enable"),
    })) return;
    setBusy(true);
    try {
      // Disabling needs a recent login: withReauth asks for the password.
      await withReauth(() => endpoints.setEmailTwoFA(next, useAuthStore.getState().csrfToken ?? ""));
      setTwofaEmail(next);
      useAuthStore.setState((state) => ({
        user: state.user ? { ...state.user, twofa_email_enabled: next } : state.user,
      }));
      success(next ? t("profile.twofa_on") : t("profile.twofa_off"));
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  const togglePersistTabs = async (next: boolean) => {
    setBusy(true);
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
      success(next ? t("profile.persist_tabs_on") : t("profile.persist_tabs_off"));
    } catch (err) {
      useTabsStore.getState().setPersistEnabled(!next);
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  const addPasskey = async () => {
    const base = t("profile.passkey_default_name");
    const used = new Set(passkeys?.map(key => (key.name || base).trim().toLowerCase()));
    let index = 1;
    while (used.has((base + " " + index).toLowerCase())) index++;
    const suggested = base + " " + index;
    const input = await uiPrompt(t("common.name"), suggested, { title: t("profile.add_passkey") });
    if (input === null) return;
    const label = input.trim() || suggested;
    let name = label;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = label + " " + n;
    setBusy(true);
    try {
      await withReauth(() => registerPasskey(useAuthStore.getState().csrfToken ?? "", name));
      const result = await endpoints.listPasskeys();
      setPasskeys(result.passkeys);
      success(t("profile.passkey_added"));
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  const removePasskey = async (key: PasskeyInfo) => {
    const label = key.name || t("profile.passkey_default_name");
    if (!await uiConfirm(t("profile.passkey_delete_confirm", { name: label }), {
      title: t("profile.passkeys_title"),
      confirmLabel: t("common.delete"),
      danger: true,
    })) return;
    setBusy(true);
    try {
      await withReauth(() => endpoints.deletePasskey(key.id, useAuthStore.getState().csrfToken ?? ""));
      setPasskeys((keys) => (keys ?? []).filter((candidate) => candidate.id !== key.id));
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  if (!user) return null;

  const formatDate = (value?: string) => (value ? new Date(value).toLocaleDateString(user.language || undefined) : "");
  const languageName = STUDIO_LANGUAGES.find((item) => item.code === user.language)?.name ?? user.language;

  return (
    <AdminWorkspace
      title={t("profile.modal_title")}
      icon="account_circle"
      footerLabel={t("profile.modal_title")}
      footerInfo={dirty ? <span className="studio-pill is-primary">{t("common.unsaved")}</span> : <span />}
      footerActions={
        <>
          <StudioButton disabled={busy || !dirty} onClick={discard}>{t("common.discard")}</StudioButton>
          <StudioButton busy={busy} busyLabel={t("common.save_busy")} icon="save" variant="primary" disabled={!dirty} onClick={() => void saveProfile()}>
            {t("common.save")}
          </StudioButton>
        </>
      }
    >
      <div className="studio-page">
        <section className="profile-identity">
          <ProfilePicture user={user} />
          <div className="profile-identity-text">
            <h3>{user.display_name || user.username}</h3>
            <p>
              <span>@{user.username}</span>
              {user.email && <span>{user.email}</span>}
            </p>
          </div>
          <div className="profile-identity-pills">
            <span className={`studio-pill${user.is_admin ? " is-primary" : ""}`}>
              <Icon name={user.is_admin ? "shield_person" : "person"} aria-hidden />
              {user.is_admin ? t("profile.role_admin") : t("profile.role_user")}
            </span>
            <span className="studio-pill"><Icon name="translate" aria-hidden /> {languageName}</span>
            {twofaEmail && <span className="studio-pill"><Icon name="verified_user" aria-hidden /> 2FA</span>}
          </div>
        </section>

        <div className="studio-cards">
          <section className="studio-card">
            <header><Icon name="badge" aria-hidden /><h4>{t("profile.section_personal")}</h4></header>
            <label className="studio-field">
              <span className="studio-field-label">{t("profile.username")}</span>
              <StudioInput value={user.username} disabled />
            </label>
            <label className="studio-field">
              <span className="studio-field-label">{t("profile.display_name")}</span>
              <StudioInput value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="studio-field">
              <span className="studio-field-label">{t("profile.email")}</span>
              <StudioInput type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <div className="studio-field">
              <span className="studio-field-label">{t("profile.language")}</span>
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
            </div>
          </section>

          <section className="studio-card">
            <header><Icon name="password" aria-hidden /><h4>{t("profile.change_password")}</h4></header>
            {user.password_login_disabled ? (
              <p className="hint">{t("profile.password_login_disabled")}</p>
            ) : (
              <form onSubmit={(event) => { event.preventDefault(); void changePassword(); }}>
                <label className="studio-field">
                  <span className="studio-field-label">{t("profile.current_password")}</span>
                  <PasswordInput autoComplete="current-password" value={currentPassword} onChange={setCurrentPassword} />
                </label>
                <label className="studio-field">
                  <span className="studio-field-label">{t("profile.new_password")}</span>
                  <PasswordInput autoComplete="new-password" value={newPassword} onChange={setNewPassword} />
                </label>
                <PasswordStrengthMeter password={newPassword} policy={passwordPolicy} username={user.username} email={email} />
                <label className="studio-field">
                  <span className="studio-field-label">{t("profile.repeat_password")}</span>
                  <PasswordInput autoComplete="new-password" value={confirmation} onChange={setConfirmation} />
                </label>
                <div className="studio-card-actions">
                  <span className="hint">{t("profile.password_policy_hint")}</span>
                  <StudioButton type="submit" disabled={busy || !currentPassword || !newPassword || !confirmation}>
                    {t("profile.change_password")}
                  </StudioButton>
                </div>
              </form>
            )}
          </section>

          <section className="studio-card">
            <header><Icon name="verified_user" aria-hidden /><h4>{t("profile.security_title")}</h4><span className="studio-card-note">{t("profile.applies_immediately")}</span></header>
            <div className="studio-setting">
              <div>
                <strong>{t("profile.twofa_email")}</strong>
                <p className="hint">{t("profile.twofa_email_hint")}</p>
              </div>
              <StudioSwitch checked={twofaEmail} disabled={busy} ariaLabel={t("profile.twofa_email")} onChange={(next) => void toggleTwofaEmail(next)} />
            </div>
            {passkeysSupported() && (
              <div className="profile-passkeys">
                <div className="profile-passkeys-head">
                  <strong>{t("profile.passkeys_title")}</strong>
                  <StudioButton icon="add" disabled={busy || passkeys === null} onClick={() => void addPasskey()}>
                    {t("profile.add_passkey")}
                  </StudioButton>
                </div>
                {passkeys === null && <p className="hint">{t("common.loading")}</p>}
                {passkeys !== null && passkeys.length === 0 && <p className="hint">{t("profile.passkeys_empty")}</p>}
                {passkeys?.map((key) => (
                  <div key={key.id} className="profile-passkey">
                    <Icon name="key" aria-hidden />
                    <div>
                      <span>{key.name || t("profile.passkey_default_name")}</span>
                      <small>
                        {t("profile.passkey_created", { date: formatDate(key.created_at) })}
                        {key.last_used_at && ` · ${t("profile.passkey_last_used", { date: formatDate(key.last_used_at) })}`}
                      </small>
                    </div>
                    <StudioButton icon="delete"
                      className="icon-button danger"
                      disabled={busy}
                      title={t("common.delete")}
                      aria-label={t("common.delete")}
                      onClick={() => void removePasskey(key)} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="studio-card">
            <header><Icon name="tab" aria-hidden /><h4>{t("profile.section_workspace")}</h4><span className="studio-card-note">{t("profile.applies_immediately")}</span></header>
            <div className="studio-setting">
              <div>
                <strong>{t("profile.dark_mode")}</strong>
                <p className="hint">{t("profile.dark_mode_hint")}</p>
              </div>
              <StudioSwitch checked={dark} ariaLabel={t("profile.dark_mode")} onChange={setDark} />
            </div>
            <StylePicker value={style.key} onChange={setStyle} />
            <div className="studio-setting">
              <div>
                <strong>{t("profile.persist_tabs")}</strong>
                <p className="hint">{t("profile.persist_tabs_hint")}</p>
              </div>
              <StudioSwitch checked={persistTabs} disabled={busy} ariaLabel={t("profile.persist_tabs")} onChange={(next) => void togglePersistTabs(next)} />
            </div>
          </section>
        </div>
      </div>
    </AdminWorkspace>
  );
}
