// The browser pages look for German labels, so they load that catalog.
import csv from "../translations/studio-de.csv?raw";
import { useI18nStore } from "../src/studio/i18n/index.ts";

// domain;key;text, a text with separators or quotes is quoted.
const rows = [...csv.matchAll(/^studio;([^;\n]+);("(?:[^"]|"")*"|[^\n]*)/gm)]
  .map(([, key, text]) => [key, text.startsWith('"') ? text.slice(1, -1).replaceAll('""', '"') : text.trim()]);
useI18nStore.setState((state) => ({ language: "de", messages: { ...state.messages, ...Object.fromEntries(rows) } }));
