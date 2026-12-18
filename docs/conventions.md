# Studio-Konventionen

Verbindliche Muster für das TonkaGo-Studio. Ergänzt die
Arbeitsregeln aus `AGENTS.md` (§ Arbeitsregeln) — Regel 11 (Doku-Pflege
für `AGENTS.md` **und** `docs/git.md`) gilt hier genauso, außerdem
wird diese Datei bei neuen Konventionen mitgepflegt.

## Verzeichnis

1. [Sprache & Form](#1-sprache--form)
2. [API-Aufrufe](#2-api-aufrufe)
3. [State](#3-state)
4. [Komponenten](#4-komponenten)
5. [Typisierung & Build](#5-typisierung--build)
6. [Dependencies](#6-dependencies)

---

## 1. Sprache & Form

- Code/Bezeichner/Commits Englisch; UI-Texte nur über
  `t("schluessel")`, Kataloge in `translations/studio-*.csv` des Cores.
- React-Funktionskomponenten mit Hooks, kein Klassen-Komponenten-Code.
- Fachliche Tabs und ihre Hilfsbausteine liegen gemeinsam unter
  `src/studio/features/<fachbereich>/`. Workspace-Ansichten liegen in
  `workspace/`, fachübergreifende Logik in `shared/` und wiederverwendbare
  UI-Bausteine in `ui/`. Gemeinsame Bausteine werden geteilt, nicht kopiert.
- Direkte DOM-Injektion in den Preview-Iframe nur über
  `IframeLayoutEditor.tsx` (+ `wysiwyg.ts`); serverseitig gerenderte
  Marker (`data-tonkago-*`) sind der Vertrag.

## 2. API-Aufrufe

- **Immer über `api/client.ts`** (`apiFetch`/`apiJson`/`apiRaw`) — nie
  rohes `fetch` mit Base-URL-Strings. Ausnahme: `keepalive`-Requests
  beim Tab-Schließen (Edit-Lock-Release) nutzen `fetch(apiUrl(...))`.
- Mutierende Calls übergeben den CSRF-Token (aus `authStore`) explizit.
- Pro Domain ein Wrapper-Modul in `src/api/`; neue Endpoints bekommen
  typisierte Funktionen, keine Inline-URLs in Komponenten.
- Fehler: `messageOf(err)` aus `shared/messages.ts` rendert API-Meldungen;
  Roh-`alert` nur für Bestätigungen (`window.confirm`).

## 3. State

- **zustand** für UI-State (Auth, Tabs, Sidebar-Suche) — kein Redux,
  kein Server-State-Cache: Tab-Daten werden pro Tab geladen und per
  SSE-Events (`tonkago:tree-changed`) frisch gezogen.
- Tab-State (Editables, Formulare) lebt **im Tab**, nicht global;
  `dirty` über `tabsStore.setDirty` — Blockiert das Schließen.
- AutoSave schreibt Debounced Drafts auf den Server; der Server
  dedupliziert (Content-Hash).

## 4. Komponenten

- Props klein halten; cross-Tab-Navigation über `useOpenTab()`
  (`workspace/tabRoutes.ts`) — Tabs sind keyed `${kind}:${ref}`.
- Gemeinsame Aktionsleisten mit `ActionFooter` umsetzen; Dialoge über
  `uiAlert`, `uiConfirm` und `uiPrompt` statt neuer nativer Dialoge öffnen.
- Eigene Studio-Dialoge verwenden `ui/Modal` mit Titel, `onClose`,
  Inhalt und optionalem `footer`; Aktionen und Zustandsprüfung bleiben
  beim Aufrufer. Für initialen Eingabefokus `data-modal-autofocus` setzen;
  bei laufenden nicht abbrechbaren Aktionen `closeDisabled` verwenden.
- Edit-Lock: `useEditLock(kind, id)` im Tab mounten; Acquire beim
  ersten Edit, Release beim Unmount (keepalive), fremder Holder →
  `EditLockBanner` mit Takeover.
- Direkte DOM-Manipulation nur im Iframe-Editor; sonst React-State.
- Referenzen immer über die globale `ReferenceInput`
 (`ui/ReferenceInput.tsx`) — ein editor-typisches Drop-Feld (Baum-
  Drag-&-Drop mit `text/tonkago-{document,asset,object}`, Picker,
  Pfad-Chips, ID-Speicherung) für Objektfelder, Properties,
  Link-Ziele und Brick-Settings. Keine zweite Referenz-Komponente
  daneben bauen; Einschränkungen über `field`/`allowedKinds`/
  `fixedKind`/`multiple` steuern.
- Geordnete Referenzlisten immer über die gemeinsame
  `TokenListField` (`ui/TokenListField.tsx`, Sortierung per
  Drag&Drop und Pfeilen, Löschen-Button hinten, „+ Hinzufügen“
  unten; Cap über `maxItems`) — genutzt von der `assetlist`-
  Brick-Einstellung, den Element-/Ordner-Pickern im Brick-Modal
  und von mehrwertigen `ReferenceInput`-Feldern (Einzel-Referenzen
  mit Cap 1). Keine zweite Chip-Listen-UI bauen.
- Sprachen immer über den globalen `LanguagePicker`
  (`ui/LanguagePicker.tsx`) — Profil-Sprache, Dokument-
  Einstellungen, Übersetzungseingabe, Sprach-Anlage und
  Fallback-Ketten in den Systemeinstellungen. Keine zweiten
  Sprach-Selects (rohe Codes/Freitext) daneben bauen; Flaggen
  ausschließlich über `FlagIcon` (`ui/FlagIcon.tsx`,
  Sprache→Land-Zuordnung dort, volle Namen via Intl).
- Eigenschaften immer über die gemeinsame `PropertiesTable`
  (`features/elements/`) rendern — Element-Tab und Verwaltung teilen
  Grid, Inline-Editoren (`PropertyValueEditor`) und SCSS
  (`components/elements/_properties-table.scss`); keine zweite
  Tabellen-Implementierung daneben bauen.
- Erfolgsmeldungen über `useToastStore` (`ui/toastStore.ts`, globaler
  `ToastStack` im Layout) statt Inline-Banner; Fehler bleiben inline
  sichtbar. Im Dokumenteditor dockt der Stack in der unteren Ecke
  des Iframe-Bereichs (`data-studio-toast-host`) über dem Footer.
- Barrierefreiheit: `role`/`aria-label` bei interaktiven
  Bausteinen, Fokus-Ring über `_base.scss`.

## 5. Typisierung & Build

- `bun run typecheck` (tsc --noEmit) muss grün sein — **keine** `any`-
  Escapes ohne Kommentar; API-Formen aus `src/api/types.ts` oder den
  Wrapper-Modulen.
- OpenAPI-Typen via `bun run codegen` (`src/api/schema.d.ts`); neuere
  Endpoints sind noch handgetippt — beim YAML-Update nachziehen.
- DoD: `bun run typecheck && bun run build` grün, dann committen
  (Submodule zuerst — siehe `docs/git.md` §5).

## 6. Dependencies

- Neue npm-Pakete nur MIT/Apache-2.0-kompatibel und nach Rücksprache
  (AGENTS-Arbeitsregel 5); bevorzugt stdlib-artige Lösungen
  (z. B. eigener WYSIWYG statt Editor-Framework).
- `bun.lock` wird committet; Builds nutzen `--frozen-lockfile`
  (Docker-Stage).
