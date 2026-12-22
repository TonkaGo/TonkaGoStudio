// Login view of the TonkaGo-Studio: password login, optional second
// factor (email code / passkey), passkey sign-in and OIDC SSO. Talks
// to the /admin/api/v1/auth endpoints and forwards successful logins
// to the studio workspace.
import {
  applyLoginTranslations,
  languageName,
  pickLoginLanguage,
  storedLoginLanguage,
  storeLoginLanguage,
  useT,
} from "../i18n";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";

import * as api from "../../api/endpoints";
import type { LoginOptions } from "../../api/types";
import { ApiError } from "../../api/client";
import logoUrl from "../ui/tonka-logo.png";
import { PasswordInput } from "./PasswordInput";
import { useAuthStore } from "./authStore";
import { passkeysSupported } from "./passkey";
import { useInstallationStyle } from "../ui/useStudioTheme";

export function LoginView() {
  const t = useT();
  useInstallationStyle();
  const login = useAuthStore((state) => state.login);
  const verifyEmailCode = useAuthStore((state) => state.verifyEmailCode);
  const loginWithPasskey = useAuthStore((state) => state.loginWithPasskey);
  const pendingTwoFactor = useAuthStore((state) => state.pendingTwoFactor);
  const clearPendingTwoFactor = useAuthStore((state) => state.clearPendingTwoFactor);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  // Deeplinks: AuthGuard remembers the requested page; after the login
  // the studio opens it (same-origin studio paths only).
  const location = useLocation();
  const requested = (location.state as { from?: unknown } | null)?.from;
  const target = typeof requested === "string" && requested.startsWith("/") && !requested.startsWith("//") && !requested.startsWith("/login")
    ? requested
    : "/";
  const [username, setUsername] = useState("");
  const usernameField = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<LoginOptions | null>(null);
  const [loginTexts, setLoginTexts] = useState<api.LoginTranslations | null>(null);
  const [language, setLanguage] = useState("");

  useEffect(() => {
    let active = true;
    void api.loginOptions()
      .then((value) => { if (active) setOptions(value); })
      .catch(() => { if (active) setOptions(null); });
    return () => { active = false; };
  }, []);

  // Sign-in language: stored choice → browser language → English.
  useEffect(() => {
    let active = true;
    void api.loginTranslations()
      .then((value) => {
        if (!active) return;
        setLoginTexts(value);
        const browser = typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : [];
        const picked = pickLoginLanguage(value.languages, storedLoginLanguage(), browser);
        setLanguage(picked);
        applyLoginTranslations(picked, value.translations);
      })
      .catch(() => { if (active) setLoginTexts(null); });
    return () => { active = false; };
  }, []);

  const chooseLanguage = (next: string) => {
    setLanguage(next);
    storeLoginLanguage(next);
    if (loginTexts) applyLoginTranslations(next, loginTexts.translations);
  };

  if (user) {
    return <Navigate to={target} replace />;
  }

  const fail = (err: unknown) => {
    setError(err instanceof ApiError ? err.message : t("login.failed"));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Password managers can populate the DOM without React change events.
      const fields = new FormData(event.currentTarget);
      const account = String(fields.get("username") ?? "");
      setUsername(account);
      const result = await login(account, String(fields.get("password") ?? ""));
      if (result === "ok") navigate(target, { replace: true });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await verifyEmailCode(code);
      navigate(target, { replace: true });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const usePasskey = async () => {
    setBusy(true);
    setError(null);
    try {
      await loginWithPasskey(usernameField.current?.value ?? username);
      navigate(target, { replace: true });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const backToPassword = () => {
    clearPendingTwoFactor();
    setCode("");
    setError(null);
  };

  const showEmailStep = pendingTwoFactor?.methods.includes("email_otp") ?? false;
  const showPasskeyStep = (pendingTwoFactor?.methods.includes("webauthn") ?? false)
    || (!pendingTwoFactor && options?.passkeys_enabled && options.passkey_passwordless);

  // Passkeys and FIDO2 security keys both sign in through WebAuthn.
  const securityKeyButton = (
    <button type="button" className="login-alt" disabled={busy} onClick={() => void usePasskey()}>
      <span>{t("login.with_security_key")}</span>
      <small>{t("login.security_key_hint")}</small>
    </button>
  );

  return (
    <div className="login-screen">
      <div className="login-backdrop" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      {loginTexts && loginTexts.languages.length > 1 && (
        <select
          className="login-language"
          aria-label={t("login.language")}
          value={language}
          onChange={(event) => chooseLanguage(event.target.value)}
        >
          {loginTexts.languages.map((code) => (
            <option key={code} value={code}>{languageName(code)}</option>
          ))}
        </select>
      )}
      <main className="login">
        <h1 className="login-brand">
          <img src={logoUrl} alt="TonkaGo" width={44} height={44} />
        </h1>
        {error && (
          <p role="alert" className="login-error">
            {error}
          </p>
        )}
        {pendingTwoFactor ? (
          <div className="login-two-factor">
            <p>{showEmailStep && showPasskeyStep ? t("login.two_factor_hint") : showEmailStep ? t("login.email_code") : t("login.with_passkey")}</p>
            {showEmailStep && (
              <form onSubmit={(event) => void submitCode(event)}>
                <label>
                  {t("login.email_code")}
                  {pendingTwoFactor.emailHint ? ` (${pendingTwoFactor.emailHint})` : ""}
                  <input
                    name="code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    autoComplete="one-time-code"
                    required
                  />
                </label>
                <button type="submit" className="login-primary" disabled={busy || !code}>
                  {busy ? "…" : t("login.verify")}
                </button>
              </form>
            )}
            {showPasskeyStep && passkeysSupported() && (
              <div className="login-alternatives">
                {showEmailStep && <p className="login-divider"><span>{t("login.or")}</span></p>}
                {securityKeyButton}
              </div>
            )}
            <button type="button" className="login-back" disabled={busy} onClick={backToPassword}>
              {t("login.back")}
            </button>
          </div>
        ) : (
          <>
            <form method="post" autoComplete="on" onSubmit={(event) => void submit(event)}>
              <label>
                {t("login.username")}
                <input
                  name="username"
                  id="username"
                  type="text"
                  ref={usernameField}
                  defaultValue={username}
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="username"
                  required
                />
              </label>
              {options?.password_enabled !== false && (
                <label>
                  {t("login.password")}
                  <PasswordInput
                    name="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
              )}
              {options?.password_enabled !== false && (
                <button type="submit" className="login-primary" disabled={busy}>
                  {busy ? t("login.submitting") : t("login.submit")}
                </button>
              )}
            </form>
            {(options?.oidc_enabled || (showPasskeyStep && passkeysSupported())) && (
              <div className="login-alternatives">
                {options?.password_enabled !== false && <p className="login-divider"><span>{t("login.or")}</span></p>}
                {options?.oidc_enabled && (
                  <button
                    type="button"
                    className="login-alt"
                    disabled={busy}
                    onClick={() => { window.location.href = api.oidcLoginURL(); }}
                  >
                    <span>{t("login.with_sso")}{options.oidc_provider ? ` (${options.oidc_provider})` : ""}</span>
                    <small>{t("login.sso_hint")}</small>
                  </button>
                )}
                {showPasskeyStep && passkeysSupported() && securityKeyButton}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
