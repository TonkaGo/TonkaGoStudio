// Error message helper shared by the studio tabs. Backend API
// errors carry German literals; for non-German studio languages the
// common ones are mapped to localized catalog keys (German keeps
// the original wording, including details).
import { ApiError } from "../../api/client";
import { t, useI18nStore } from "../i18n";

const BACKEND_MESSAGE_KEYS: Record<string, string> = {
  "Nicht eingeloggt.": "errors.unauthorized",
  "Ungültiges JSON.": "errors.bad_json",
  "Keine Berechtigung.": "errors.forbidden",
  "Nicht gefunden.": "errors.not_found",
  "Konflikt. Bitte erneut versuchen.": "errors.conflict",
  "Nicht verfügbar.": "errors.unavailable",
  "Ungültige Zugangsdaten.": "errors.invalid_credentials",
};

function localize(message: string): string {
  if (useI18nStore.getState().language === "de") return message;
  const key = BACKEND_MESSAGE_KEYS[message]
    ?? (message.startsWith("Keine Berechtigung") ? "errors.forbidden" : undefined);
  return key ? t(key) : message;
}

export function messageOf(err: unknown): string {
  if (err instanceof ApiError) {
    if (Object.keys(err.fields).length > 0) {
      const details = Object.entries(err.fields)
        .map(([field, codes]) => `${field}: ${codes.join(", ")}`)
        .join("; ");
      return `${localize(err.message)} (${details})`;
    }
    return localize(err.message);
  }
  if (err instanceof Error) {
    return localize(err.message);
  }
  return t("errors.action_failed");
}
