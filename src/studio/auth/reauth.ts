// withReauth runs a security-sensitive request (disable the email
// code, change the email, manage passkeys). When the server answers
// reauth_required (the login is older than the recent-auth window),
// the user confirms with the password (POST /auth/me/reauth) and the
// request runs once more. A cancelled prompt rethrows the original
// error; a wrong password asks again.
import { ApiError, apiFetch } from "../../api/client";
import { useAuthStore } from "./authStore";
import { t } from "../i18n";
import { uiPrompt } from "../ui/dialogs";

export class ReauthCancelled extends Error {
  constructor() {
    super("reauth cancelled");
  }
}

export function isReauthRequired(err: unknown): boolean {
  return err instanceof ApiError && err.code === "reauth_required";
}

export async function withReauth<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (!isReauthRequired(err)) throw err;
  }
  let message = t("profile.reauth_message");
  for (;;) {
    const password = await uiPrompt(message, "", {
      title: t("profile.reauth_title"),
      confirmLabel: t("profile.reauth_confirm"),
      inputType: "password",
    });
    if (password === null) throw new ReauthCancelled();
    try {
      await apiFetch("/auth/me/reauth", {
        method: "POST",
        body: JSON.stringify({ password }),
      }, useAuthStore.getState().csrfToken ?? "");
      break;
    } catch (err) {
      if (err instanceof ApiError && err.code === "invalid_credentials") {
        message = `${t("profile.reauth_wrong")} ${t("profile.reauth_message")}`;
        continue;
      }
      throw err;
    }
  }
  return action();
}
