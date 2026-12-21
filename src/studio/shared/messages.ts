// Error message helper shared by the studio tabs. Backend API
// errors carry a stable code plus a German literal message;
// messageOf resolves the code to a localized catalog key first
// (errors.<code>), then falls back to the known German literals.
// The German UI always keeps the backend wording (incl. details).
import { ApiError } from "../../api/client";
import { t, useI18nStore } from "../i18n";

const BACKEND_CODE_KEYS: Record<string, string> = {
  unauthorized: "errors.unauthorized",
  bad_request: "errors.bad_request",
  forbidden: "errors.forbidden",
  not_found: "errors.not_found",
  conflict: "errors.conflict",
  document_version_conflict: "errors.document_version_conflict",
  unavailable: "errors.unavailable",
  invalid_credentials: "errors.invalid_credentials",
  validation_failed: "errors.validation_failed",
};

const BACKEND_MESSAGE_KEYS: Record<string, string> = {
  "Nicht eingeloggt.": "errors.unauthorized",
  "Ungültiges JSON.": "errors.bad_request",
  "Keine Berechtigung.": "errors.forbidden",
  "Nicht gefunden.": "errors.not_found",
  "Konflikt. Bitte erneut versuchen.": "errors.conflict",
  "Nicht verfügbar.": "errors.unavailable",
  "Ungültige Zugangsdaten.": "errors.invalid_credentials",
};

const FIELD_CODE_KEYS: Record<string, string> = {
  required: "fields.required",
  type: "fields.type",
  too_many: "fields.too_many",
  option: "fields.option",
  invalid: "fields.invalid",
};

function localizeFieldCode(code: string): string {
  if (useI18nStore.getState().language === "de") return code;
  const key = FIELD_CODE_KEYS[code];
  return key ? t(key) : code;
}

function localize(code: string | undefined, message: string): string {
  if (useI18nStore.getState().language === "de") return message;
  const byCode = code ? BACKEND_CODE_KEYS[code] : undefined;
  if (byCode) return t(byCode);
  const byMessage = BACKEND_MESSAGE_KEYS[message]
    ?? (message.startsWith("Keine Berechtigung") ? "errors.forbidden" : undefined);
  return byMessage ? t(byMessage) : message;
}

export function messageOf(err: unknown): string {
  if (err instanceof ApiError) {
    if (Object.keys(err.fields).length > 0) {
      const details = Object.entries(err.fields)
        .map(([field, codes]) => `${field}: ${codes.map((code) => localizeFieldCode(code)).join(", ")}`)
        .join("; ");
      return `${localize(err.code, err.message)} (${details})`;
    }
    return localize(err.code, err.message);
  }
  if (err instanceof TypeError) {
    // Browser network failures ("Failed to fetch" and friends)
    // get one clear localized message instead of raw engine text.
    return t("errors.network");
  }
  if (err instanceof Error) {
    return localize(undefined, err.message);
  }
  return t("errors.action_failed");
}
