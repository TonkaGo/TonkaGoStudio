// Studio interface translations. Keys are clean English identifiers
// (like `documents.publish`); translations live in the translation
// domain "studio" and follow the language of the signed-in user. The
// English fallback comes from the generated catalog so the interface
// never shows raw keys; the user language overlays it.
import { useCallback, useSyncExternalStore } from "react";
import { create } from "zustand";

import { listTranslations } from "../../api/translations";
import { useAuthStore } from "../auth/authStore";
import { EN_FALLBACK } from "./catalog";

export const STUDIO_DOMAIN = "studio";

export const STUDIO_LANGUAGES = [
  { code: "en", name: "English" },
  { code: "de", name: "Deutsch" },
  { code: "fr", name: "Français" },
  { code: "it", name: "Italiano" },
  { code: "es", name: "Español" },
] as const;

export type TranslateParams = Record<string, string | number>;

function interpolate(text: string, params?: TranslateParams): string {
  if (!params) return text;
  return text.replace(/\{\{?(\w+)\}\}?/g, (match, name: string) => {
    if (match.length !== name.length + 2 || !Object.hasOwn(params, name)) return match;
    return params[name] == null ? match : String(params[name]);
  });
}

export const FALLBACK_LANGUAGE = "en";

interface I18nState {
  language: string;
  messages: Record<string, string>;
}

// useI18nStore is a plain zustand store without a provider; tests can
// inject messages directly with setState.
export const useI18nStore = create<I18nState>(() => ({ language: "", messages: { ...EN_FALLBACK } }));

// messagesFor builds the active messages: the English catalog first,
// then the rows of the requested language (catalog keys and unknown
// keys such as plugin translations overlay by key).
export function messagesFor(language: string, rows: { key: string; language: string; text: string }[]): Record<string, string> {
  const messages: Record<string, string> = { ...EN_FALLBACK };
  const code = language || FALLBACK_LANGUAGE;
  for (const row of rows) {
    if (row.language === code && row.text) messages[row.key] = row.text;
  }
  return messages;
}

// t translates the given key; `{name}` placeholders take the params.
export function t(key: string, params?: TranslateParams): string {
  const messages = useI18nStore.getState().messages;
  return interpolate(messages[key] ?? EN_FALLBACK[key] ?? key, params);
}

// useT re-renders the calling component when the translations change.
// useSyncExternalStore with an explicit server snapshot keeps server-side
// rendering (and renderToStaticMarkup in tests) on the current state;
// zustand's hook would fall back to the initial state there.
export function useT(): typeof t {
  const messages = useSyncExternalStore(
    useI18nStore.subscribe,
    () => useI18nStore.getState().messages,
    () => useI18nStore.getState().messages,
  );
  return useCallback((key: string, params?: TranslateParams) => {
    return interpolate(messages[key] ?? EN_FALLBACK[key] ?? key, params);
  }, [messages]);
}

let loadToken = 0;

// loadStudioTranslations replaces the active messages; a failed load
// keeps the English fallback instead of showing texts of another
// language.
export async function loadStudioTranslations(language: string): Promise<void> {
  const token = ++loadToken;
  if (!language) {
    useI18nStore.setState({ language: "", messages: { ...EN_FALLBACK } });
    return;
  }
  try {
    const [base, overlay] = await Promise.all([
      listTranslations(FALLBACK_LANGUAGE, STUDIO_DOMAIN),
      language === FALLBACK_LANGUAGE ? Promise.resolve([]) : listTranslations(language, STUDIO_DOMAIN),
    ]);
    if (token !== loadToken) return;
    useI18nStore.setState({ language, messages: messagesFor(language, [...base, ...overlay]) });
    setPageLanguage(language);
  } catch {
    if (token === loadToken) useI18nStore.setState({ language, messages: { ...EN_FALLBACK } });
  }
}

// setPageLanguage tells browsers, screen readers and date formats the language.
function setPageLanguage(language: string): void {
  if (typeof document !== "undefined") document.documentElement.lang = language;
}

// Sign-in language: chosen on the login page before a session exists.
// After login the profile language of the user takes over again.
const LOGIN_LANGUAGE_KEY = "tonkago.loginLanguage";

export function storedLoginLanguage(): string {
  try {
    return localStorage.getItem(LOGIN_LANGUAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function storeLoginLanguage(language: string): void {
  try {
    localStorage.setItem(LOGIN_LANGUAGE_KEY, language);
  } catch {
    // storage unavailable (private mode): the choice lasts for this page only
  }
}

// pickLoginLanguage prefers the stored choice, then the browser
// languages (exact tag, then base language), then English, then the
// first available language.
export function pickLoginLanguage(available: string[], stored: string, browser: readonly string[]): string {
  if (stored && available.includes(stored)) return stored;
  for (const tag of browser) {
    const lower = tag.toLowerCase();
    if (available.includes(lower)) return lower;
    const base = lower.split("-")[0];
    if (available.includes(base)) return base;
  }
  if (available.includes(FALLBACK_LANGUAGE)) return FALLBACK_LANGUAGE;
  return available[0] ?? FALLBACK_LANGUAGE;
}

// languageName shows a language in its own name ("Deutsch", "Français").
export function languageName(code: string): string {
  const known = STUDIO_LANGUAGES.find((entry) => entry.code === code);
  if (known) return known.name;
  try {
    const name = new Intl.DisplayNames([code], { type: "language" }).of(code);
    if (name) return name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    // invalid tag: show the code
  }
  return code;
}

// applyLoginTranslations activates the login texts of one language. It
// is ignored once a user is signed in so the profile language wins.
export function applyLoginTranslations(language: string, rows: { key: string; language: string; text: string }[]): void {
  if (useAuthStore.getState().user) return;
  loadToken++;
  useI18nStore.setState({ language, messages: messagesFor(language, rows) });
  setPageLanguage(language);
}

let started = false;

// startStudioI18n follows the user language of the auth store.
export function startStudioI18n(): void {
  if (started) return;
  started = true;
  let current: string | undefined;
  const apply = (language: string | undefined) => {
    if (language === current) return;
    current = language;
    void loadStudioTranslations(language ?? "");
  };
  apply(useAuthStore.getState().user?.language);
  useAuthStore.subscribe((state) => apply(state.user?.language));
}
