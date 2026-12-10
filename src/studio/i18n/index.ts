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
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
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
  } catch {
    if (token === loadToken) useI18nStore.setState({ language, messages: { ...EN_FALLBACK } });
  }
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
