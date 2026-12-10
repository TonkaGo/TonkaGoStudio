// System settings tab: the ReferenceCMS-style sections render with their
// inputs; the effective source badge of the debug mail redirect shows
// where the redirect comes from (ENV wins over the studio value).
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SettingsTab } from "../src/studio/features/administration/SettingsTab";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "assets.type_documents": "Dokumente",
    "common.save": "Speichern",
    "documents.navigation": "Navigation",
    "documents.version": "Version",
    "documents.versions": "Versionen",
    "emaillog.document": "Dokument",
    "layout.group_localization": "Lokalisierung",
    "link.target_standard": "Standard",
    "properties.for_documents": "Dokumente",
    "roles.for_documents": "Dokumente",
    "schema.subtype_documents": "Dokumente",
    "schema.tab": "Tab",
    "settings.autosave": "Dokumente automatisch speichern",
    "settings.default_badge": "Standard",
    "settings.kind_documents": "Dokumente",
    "settings.section_versions": "Dokumente – Versionen",
    "settings.section_website": "Website – Standard-Site",
    "settings.title": "Systemeinstellungen",
    "thumbnails.standard": "Standard",
  },
}));
// Additional German texts (dynamically built or fragment-matched expectations).
useI18nStore.setState((state) => ({
  messages: {
    ...state.messages,
    "settings.section_localization": "Lokalisierung & Internationalisierung",
    "settings.language_code_hint": "Code (z. B. fr)",
    "settings.language_name_hint": "Name (z. B. Français)",
    "settings.language_add": "Sprache hinzufügen",
    "settings.fallbacks_hint": "Fallbacks zeigen fehlende Werte aus Ersatzsprachen an, ohne gespeicherte Daten zu verändern. Pflichtsprachen verlangen, dass Pflichtfelder von Objekten in jeder Pflichtsprache ausgefüllt sind.",
    "settings.debug_translations": "Übersetzungen markieren",
    "settings.debug_translations_hint": "Übersetzungstexte der Site zeigen ihren Schlüssel (Debug-Ausgabe).",
    "settings.debug_mail": "Debug-E-Mail-Adressen",
    "settings.debug_mail_hint": "Komma-getrennt; alle ausgehenden E-Mails inkl. BCC und Newsletter landen nur noch bei diesen Adressen. Eine gesetzte Umgebungsvariable hat stets Vorrang.",
    "settings.no_default_site": "Keine Standard-Site gefunden.",
    "settings.keep_recent": "neueste behalten",
    "settings.days": "Tage",
    "settings.versions_retention_hint": "Ältere Versionen werden stündlich bereinigt; die neuesten Versionen, junge Versionen und die letzte veröffentlichte bleiben geschützt. Eine gesetzte Umgebungsvariable (TONKAGO_VERSIONS_*) hat Vorrang.",
    "settings.tree_page_size": "Einträge pro Baumseite",
    "settings.tree_page_size_hint": "Seitenweise Laden der Bäume (10–100 Einträge).",
    "settings.section_website": "Website – Standard-Site",
    "settings.section_versions": "Dokumente – Versionen",
    "settings.autosave": "Dokumente automatisch speichern",
    "settings.autosave_hint": "Automatisches Speichern gilt für Editables in Seiten und Snippets und legt derzeit Speicherversionen an.",
  },
}));

test("settings tab renders the collapsible sections and the save footer", () => {
  const html = renderToStaticMarkup(<SettingsTab />);
  expect(html).toContain("Systemeinstellungen");
  expect(html).toContain("Lokalisierung &amp; Internationalisierung");
  expect(html).toContain("Debug");
  expect(html).toContain("Website – Standard-Site");
  expect(html).toContain("Dokumente – Versionen");
  expect(html).toContain("Dokumente automatisch speichern");
  expect(html).toContain("Navigation");
  expect(html).toContain('aria-label="Systemeinstellungen"');
  expect(html).toContain("Speichern");
});
