// Login view of the TonkaGo-Studio: talks to POST /admin/api/v1/auth/login
// and forwards successful logins to the studio workspace.
import { useT } from "../i18n";
import { FormEvent, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import logoUrl from "../ui/tonka-logo.png";
import { useAuthStore } from "./authStore";

export function LoginView() {
  const t = useT();
  const login = useAuthStore((state) => state.login);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("login.failed"));
    } finally {
      setBusy(false);
    }
  };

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
        <label>
          {t("login.password")}
          <input
            type="password"
            name="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Anmelden …" : "Anmelden"}
        </button>
      </form>
    </main>
  );
}
