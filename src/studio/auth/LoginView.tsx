// Login view of the TonkaGo-Studio: password login, optional second
// factor (email code / passkey), passkey sign-in and OIDC SSO. Talks
// to the /admin/api/v1/auth endpoints and forwards successful logins
// to the studio workspace.
import { useT } from "../i18n";
import { FormEvent, useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import * as api from "../../api/endpoints";
import type { LoginOptions } from "../../api/types";
import { ApiError } from "../../api/client";
import logoUrl from "../ui/tonka-logo.png";
import { PasswordInput } from "./PasswordInput";
import { useAuthStore } from "./authStore";
import { passkeysSupported } from "./passkey";

export function LoginView() {
  const t = useT();
  const login = useAuthStore((state) => state.login);
  const verifyEmailCode = useAuthStore((state) => state.verifyEmailCode);
  const loginWithPasskey = useAuthStore((state) => state.loginWithPasskey);
  const pendingTwoFactor = useAuthStore((state) => state.pendingTwoFactor);
  const clearPendingTwoFactor = useAuthStore((state) => state.clearPendingTwoFactor);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<LoginOptions | null>(null);

  useEffect(() => {
    let active = true;
    void api.loginOptions()
      .then((value) => { if (active) setOptions(value); })
      .catch(() => { if (active) setOptions(null); });
    return () => { active = false; };
  }, []);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const fail = (err: unknown) => {
    setError(err instanceof ApiError ? err.message : t("login.failed"));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await login(username, password);
      if (result === "ok") navigate("/", { replace: true });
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
      navigate("/", { replace: true });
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
      await loginWithPasskey(username);
      navigate("/", { replace: true });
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

  return (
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
          <p>{t("login.two_factor_hint")}</p>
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
              <button type="submit" disabled={busy || !code}>
                {busy ? "…" : t("login.verify")}
              </button>
            </form>
          )}
          {showPasskeyStep && passkeysSupported() && (
            <button type="button" disabled={busy} onClick={() => void usePasskey()}>
              {t("login.with_passkey")}
            </button>
          )}
          <button type="button" disabled={busy} onClick={backToPassword}>
            {t("login.back")}
          </button>
        </div>
      ) : (
        <>
          <form onSubmit={(event) => void submit(event)}>
            <label>
              {t("login.username")}
              <input
                name="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />
            </label>
            {options?.password_enabled !== false && (
              <label>
                {t("login.password")}
                <PasswordInput
                  name="password"
                  value={password}
                  onChange={setPassword}
                  autoComplete="current-password"
                  required
                />
              </label>
            )}
            {options?.password_enabled !== false && (
              <button type="submit" disabled={busy}>
                {busy ? t("login.submitting") : t("login.submit")}
              </button>
            )}
          </form>
          {options?.oidc_enabled && (
            <button type="button" disabled={busy} onClick={() => { window.location.href = api.oidcLoginURL(); }}>
              {t("login.with_sso")}{options.oidc_provider ? ` (${options.oidc_provider})` : ""}
            </button>
          )}
          {showPasskeyStep && passkeysSupported() && (
            <button type="button" disabled={busy} onClick={() => void usePasskey()}>
              {t("login.with_passkey")}
            </button>
          )}
        </>
      )}
    </main>
  );
}
