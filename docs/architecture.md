# Studio-Architektur

SPA-Architektur des TonkaGo-Studios. Verbindliche Grundregeln stehen in
`AGENTS.md` (Arbeitsregeln); dieses Dokument beschreibt die Umsetzung im
Studio-Repo und wird bei jeder Architektur-Änderung mitgepflegt.

## Verzeichnis

1. [Grundgerüst & Rendering](#1-grundgerüst--rendering)
2. [Routing & URL-Sync](#2-routing--url-sync)
3. [State: zustand-Stores](#3-state-zustand-stores)
4. [API-Layer](#4-api-layer)
5. [Events (SSE)](#5-events-sse)
6. [Editier-Flows](#6-editier-flows)
7. [Dokument-Editor (Iframe)](#7-dokument-editor-iframe)
8. [Styling](#8-styling)

---

## 1. Grundgerüst & Rendering

- **Entry:** `src/main.tsx` → `App.tsx` mit `BrowserRouter`
  (`basename="/admin"`): `/login` → `LoginView`, `/*` → `AuthGuard` +
  `StudioLayout`, globales `ModalHost`.
- **`StudioLayout.tsx`:** linke Icon-Leiste mit Logo, Profilmenü
  (eigene Profildaten, Passwortwechsel und Abmelden), Benachrichtigungen,
  Suche und Bereichs-Umschaltern; linke Sidebar (Inhalte:
  Dokument-/Asset-/Objekt-Baum; Verwaltung:
  modulares Menü), rechts der `WorkspaceTabs`-Bereich, dazu
  `UploadProgressModal` und `SearchModal`.
- **Bereiche:** `area`-State (`content` | `admin`) — initiale Area aus
  `user.perspective`, URL-Sync schaltet automatisch um.
- **`SectionSubnav`** (`studio/ui/SectionSubnav.tsx`) ist die gemeinsame
  horizontale Tab-Leiste für Editorabschnitte. Sie wird in Dokument-, Asset-
  und Objekt-Editoren sowie für responsive Thumbnail-Media-Queries genutzt,
  inklusive Tastaturnavigation und zugänglichen Tab-Panel-Referenzen.
  Native Bundle-Module können dieselbe Komponente als `sdk.SectionSubnav`
  mit pluginseitigem Zustand über `sdk.useState` verwenden.
  `WorkspaceTabs` bleibt davon getrennt und verwaltet geöffnete Elemente.
- **Ordner:** `studio/features/` bündelt Editoren und ihre Hilfsbausteine
  nach Fachbereich. `studio/shared/` enthält fachübergreifende Logik,
  `studio/ui/` wiederverwendbare UI-Bausteine und `studio/workspace/`
  Tabverwaltung und eigenständige Workspace-Ansichten.
- **Erweiterungen:** Kompilierte Bundles liefern Navigationseinträge und
  eigene Workspace-Tabs als native Studio-Module oder mit sandboxed Iframe. Die Studio-URL
  `/admin/plugin-view/<kodierte-Plugin-Route>` ist von der tatsächlichen
  Plugin-Route getrennt, sodass Neuladen die SPA statt des Iframe-Inhalts
  lädt. Native Module definieren ihre Untertabs selbst über das Studio-SDK;
  mit `replacesPlugin` kann ein registrierter nativer Menüeintrag die
  Iframe-Einträge des Bundles ausblenden; ohne diesen Eintrag bleibt die
  Iframe-Navigation als Rückfall erhalten. Ein optierter `sidebar`-Eintrag
  öffnet das Plugin direkt über einen Button in der linken Icon-Leiste;
  native Ersetzungen unterdrücken doppelte Iframe-Buttons. Iframe-Plugins
  verwalten ihre eigene Oberfläche. Frei injizierbare
  React-Tabs innerhalb bestehender Editoren sind noch kein definierter
  Erweiterungspunkt.
- **Inline-Text-Editables:** `inlineEditable.ts` ersetzt
  den Inhalt der eingebauten Input- und Textarea-Marker durch native
  Textfelder und meldet Eingaben über den bestehenden Editable-Callback.
  Custom-Editable-Widgets bleiben unverändert. Im Bearbeitungsmodus rendert
  der Core Textarea-Inhalt mit einem Inline-Element, damit verschachtelte
  Absätze nicht vom HTML-Parser aus dem Marker herausgelöst werden; die
  Live-Ausgabe bleibt unverändert. WYSIWYG rendert seinen Bearbeitungsmarker
  direkt am öffentlichen Wurzelelement und nutzt den expliziten Inline-Modus
  von `wysiwyg.ts`: Die Werkzeugleiste liegt außerhalb des Inhalts und
  Änderungen werden über denselben Callback gemeldet. Die normalen
  WYSIWYG-Einsatzstellen behalten ihren bisherigen Editor. Area-Bricks
  verwenden dieselben Marker und Callback-Pfade: Link-Bricks öffnen das
  gemeinsame Link-Modal und speichern das vollständige Link-Datenobjekt;
  Richtext-Bricks sind direkt als WYSIWYG editierbar. Bild-Editables
  übernehmen Alt-Text und Titel aus den Asset-Metadaten, sofern kein
  Editable-Alt-Text gesetzt ist. Im Inline-Modus wird ausschließlich
  Klartext aus der Zwischenablage eingefügt und Inhalts-Drop unterbunden;
  die serverseitige HTML-Allowlist gilt weiterhin.
  Weitere Editable-Typen sind noch offen.
- **Dokument-Schreibvorgänge:** Pro geöffnetem Dokument serialisiert
  `autosaveQueue.ts` AutoSave, Speichern, Veröffentlichen und Wiederherstellen.
  Neuere ausstehende AutoSave-Werte ersetzen ältere, und Revisionszähler
  verhindern, dass eine ältere Antwort neuere Eingaben als gespeichert
  markiert. Offene Dokument-Tabs bleiben bei Tabwechseln gemountet; eine
  Browserwarnung schützt beim Verlassen mit ungespeicherten Änderungen.
  Die Warteschlange koordiniert keine getrennten Browser und kann einen
  bereits begonnenen Server-Request beim Schließen nicht zurücknehmen.
  Editor und Vorschau laden beide den Arbeitsstand, mit Live-Fallback nur
  wenn kein Entwurf existiert. Eine Datenbankmarkierung unterscheidet leere
  Entwürfe von fehlenden. Neue Dokumentversions-Snapshots speichern zu jedem
  Editable seinen Typ; ältere Snapshots ohne Typen werden nicht restauriert.
  Eingebaute Checkboxen verwenden intern `core/checkbox` (außerhalb der
  erlaubten Plugin-Key-Syntax), damit ein Plugin namens `checkbox` unverändert
  bleibt. `label` und `class` werden im Editmodus gerendert; `reload=true`
  wird ausdrücklich abgewiesen, solange ein verlustfreier Reload fehlt.
  `core/multiselect` speichert geordnete Zeichenketten und erhält auch
  entfernte Template-Optionen; `core/table` speichert eine begrenzte
  rechteckige Textmatrix. Beide werden serverseitig für Save, Publish und
  Restore validiert. Die Mehrfachauswahl validiert keine Template-Allowlist.
  `core/numeric` und `core/date` speichern eine Zahl bzw. ein Kalenderdatum
  oder `null`. Save, Publish und Restore prüfen serverseitig Datenform und
  Datum; Numeric-Grenzen, Präzision und Pflichtfeld werden nur im Studio
  geprüft, da Template-Optionen dem Service nicht vertrauenswürdig vorliegen.
  Ungültige Eingaben blockieren Speichern und Veröffentlichen; der verborgene Editor bleibt
  bei Bereichswechseln gemountet, damit diese Eingaben erhalten bleiben.
  Ein angezeigter Numeric-Default wird beim Speichern übernommen, wenn noch
  kein Wert existiert. Eine gespeicherte `null` bleibt dagegen leer.
  `core/pdf` speichert eine kanonische Asset-ID oder eine leere Zeichenkette.
  Der Service prüft PDF-Typ und Leserecht bei Save, Publish und Restore;
  Abhängigkeiten aus Entwurf und Live-Inhalt schützen vor regulärem Löschen.
  Die öffentliche Ausgabe verwendet die originale Asset-URL, keine
  Bild-Thumbnail-URL. Eine erzwungene Löschung kann eine ungültige
  Referenz hinterlassen.
  `core/video` speichert eine kanonische Asset-ID oder eine leere
  Zeichenkette und prüft bei Save, Publish und Restore den lokalen
  Video-Assettyp sowie `video/*`-MIME. Die Studio-Auswahl zeigt eine
  lokale Player-Vorschau; Remote-Quellen sind nicht zugelassen.
  `core/snippet` speichert eine Dokument-ID oder leer. Die Studio-Auswahl
  akzeptiert nur Snippet-Dokumente; Service und Preview prüfen Zieltyp und
  Dokumentzugriff. Die Vorschau und öffentliche Ausgabe rendern den
  Snippet-Content vor dem Layout-Head, begrenzen Rekursion und deaktivieren
  den SSR-Cache für Seiten mit Snippets. Beide Editables schützen ihre
  referenzierten Ziele über Live- und Draft-Abhängigkeiten.
  `core/renderlet` ist read-only und ruft ausschließlich explizit mit
  `WithRenderlet` registrierte Projekt-Callbacks unter einem festen Namen auf;
  Controller- und URL-Auflösung sind nicht template-gesteuert.
  `.Doc.ScheduledBlock` nutzt Brick-Areas mit optionalen UTC-Grenzen
  `visible_from` und `visible_until`; das Zeitfenster ist links inklusive und
  rechts exklusiv. Studio validiert die Eingabe, der Service prüft sie
  nochmals beim Speichern, Veröffentlichen und Wiederherstellen. Seiten mit
  geplanten Blöcken umgehen den SSR-Cache.
  Tabellenlöschungen nutzen den gemeinsamen Bestätigungsdialog. Die
  Bildauswahl prüft den Asset-Typ vor Übernahme und hält den Dialog bei
  einem Fehler geöffnet.
- **`ActionFooter`** vereinheitlicht die Aktionsleisten von Dokumenten,
  Assets, Klassen und Feldsammlungen. `ModalHost` hält den Tastaturfokus
  im Dialog und gibt ihn nach Abschluss der Dialogwarteschlange zurück.

## 2. Routing & URL-Sync

- Jeder Tab hat eine eigene URL (`workspace/tabRoutes.ts`):
  `/admin/documents/17`, `/admin/objects-grid`, `/admin/roles` …
  `tabFromPath()` parsed die URL zurück in ein Tab-Ziel, ein Reload
  stellt die offenen Tabs wieder her.
- **`tabsStore`** (`workspace/tabsStore.ts`): Tabs sind keyed
  `${kind}:${ref}`; `dirty`-Flag blockt das Schließen (Close-Guard im
  `WorkspaceTabs`), `forceClose` für explizites Verwerfen, Rechtsklick-
  Menü für Bulk-Close.

## 3. State: zustand-Stores

| Store | Datei | Zweck |
|---|---|---|
| `authStore` | `studio/auth/authStore.ts` | `user`, `csrfToken`, `ready`; Login/Logout/Refresh; 401 → globales `tonkago:unauthorized`-Event |
| `tabsStore` | `workspace/tabsStore.ts` | Offene Tabs, aktiver Tab, Dirty-Flags, Close-Guards |
| `sidebarSearch` | `tree/sidebarSearch.ts` | Suchfeld der Sidebar |

Server-State kommt bewusst **nicht** in einen globalen Cache: Daten
werden pro Tab geladen und per SSE-Events (`useStudioEvents` →
`tonkago:tree-changed`) invalidiert/aktualisiert.

## 4. API-Layer

- Der Thumbnail-Editor sendet allgemeine Ausgabeoptionen, Gruppe und
  Beschreibung sowie Media-Query-Varianten mit optionalen eigenen
  Transformationslisten an die Thumbnail-API. Ohne eigene Liste wird die
  Standardliste übernommen; eine leere Liste erhält im Pipeline-Modus bei
  1× die Originalgröße. Bisherige Größen-/Moduskonfigurationen werden für
  den Editor beim Laden in Transformationen überführt und Varianten-Overrides
  globaler Optionen einschließlich Qualität entfernt. In der Datenbank
  werden diese Änderungen erst beim Speichern übernommen. Responsive Quellen
  werden für Image-Editables und Bild-Bricks im
  `<picture>`-Element ausgegeben. Beide verwenden denselben serverseitigen
  Renderer und Asset-Metadaten für Alt-Text/Titel; ein gesetzter Editable-
  Alt-Text hat Vorrang vor dem Asset-Alt-Text.
- **`api/client.ts`** ist die Zentrale: `apiFetch`/`apiJson` mit
  `credentials: "include"`, `X-CSRF-Token`-Header (aus `authStore`),
  `ApiError` (status/code/message/fields) und 401 → `tonkago:unauthorized`.
- **Home-Seiten:** Der Seitenbaum bearbeitet für jede Home-Seite eine
  eigene Site mit Hauptdomain und zusätzlichen Domains; Fehlerseiten können
  über den Dokumentbaum oder die Dokumentauswahl zugewiesen werden. Interne
  Link-Dokumente bleiben innerhalb einer Site relativ und nutzen für andere
  Sites deren Hauptdomain, sofern vorhanden. Die Standard-Home-Seite ist auswählbar. Ohne
  Auswahl gilt die erste Home-Seite im Dokumentbaum.
- **Pro Domain ein Wrapper-Modul** in `src/api/`: `documents.ts`,
  `assets.ts`, `roles.ts`, `fieldcollections.ts`, `search.ts`, … Jedes
  exportiert typisierte Funktionen; Roh-Responses mit Status-Zugriff
  gehen durch `apiRaw` (z. B. Data-Loss-Handling beim Klassen-Save).
- **OpenAPI:** `bun run codegen` generiert `src/api/schema.d.ts` aus
  `../openapi/admin-v1.yaml` (die späteren Endpoint-Runden liegen noch
  nicht im YAML — die Wrapper für sie sind handgeschrieben).
- Mutierende Aufrufe übergeben den CSRF-Token **immer** explizit
  (drittes Argument).
- **Eigenes Profil:** `PUT /auth/me` bearbeitet nur eigene Profildaten.
  `POST /auth/me/password` prüft das aktuelle Passwort und rotiert die
  aktuelle Session samt CSRF-Token; andere Sessions werden nicht widerrufen.
  Fehler beim Abmelden werden angezeigt, statt einen erfolgreichen Logout
  vorzutäuschen.

## 5. Events (SSE)

`useStudioEvents.ts` öffnet `EventSource /admin/api/v1/events`
(Session-Cookie authentifiziert) und übersetzt Server-Events
(`document.published`, `job.done`, …) in das window-Event
`tonkago:tree-changed`, auf das Bäume und Grids mit Reload reagieren.

## 6. Editier-Flows

- **Übersetzungen (`features/translations/TranslationsTab.tsx`):** Texte werden nach Schlüssel
  gruppiert und je Sprache in einer bearbeitbaren Tabellenspalte angezeigt.
  Import und Export bleiben verfügbar; das Löschen betrifft alle Sprachen
  eines Schlüssels und erfordert eine Bestätigung.
- **Dokumente (`features/documents/DocumentTab.tsx`):** Abschnitts-Navigation (Edit/
  Preview/Eigenschaften/Versionen/Extras/Workflow), Einstellungs-Sidebar,
  einklappbare Sidebar mit links angeordneter Symbolleiste, einem aktiven
  Abschnitt und einer Block-Palette für Klick und Drag-and-drop sowie
  randbündige Aktionsleiste,
  **Iframe-Layout-Editor** (`IframeLayoutEditor.tsx`): rendert
  `/documents/{id}/preview` same-origin und injiziert pro Area eine
  Brick-Toolbar, pro Brick Feld-Widgets (inkl. WYSIWYG via `wysiwyg.ts`)
  und pro Editable-Marker Inline-Controls; Struktur-Änderungen mutieren
  den Iframe-DOM direkt. Draft/AutoSave (Debounce → `POST /save`),
  Publish/Unpublish, Versions-Panel (Restore), Translations-Panel.
- **Arbeitsbereich:** Bereichsübergreifend randbündige Tab-Leiste und
  unabhängig scrollender Inhalt; Dokumente, Assets, Objekte, Klassen und
  Feldsammlungen haben eine untere Aktionsleiste.
- **E-Mail-Templates:** E-Mail-Dokumente können ein vom Seitenlayout
  getrenntes `site/emails/*.html`-Template mit Editables und separatem
  Entwurf verwenden. Für den Versand werden relative Links und Bildquellen
  derzeit abgewiesen. Ein E-Mail-Dokument soll ohne Unterteilung nach
  Verwendungszweck für Kontaktformulare und Newsletter einsetzbar sein;
  „Newsletter“ bezeichnet nur ein Beispiel-Template. Kontaktformulare und
  ihre MVC-Controller sind im Skeleton vorgesehen; die Verarbeitung wird
  nicht im Studio konfiguriert. Formularanbindung, Personalisierung und
  Newsletter-Queue sind offen.
- **Objekte (`features/objects/ObjectTab.tsx`):** Formular aus der
  Klassendefinition (inkl. lokalisierte Felder mit Sprach-Chips,
  Field-Collection-Editor). Die gemeinsame Abschnittsnavigation trennt
  Bearbeitung, Versionen, ElementExtras und Workflow; die Tabs des
  Klassenlayouts bleiben innerhalb der Bearbeitung. Optimistic Locking
  (`base_version`), Publish/Unpublish und Restore.
- **Klassen und Feldsammlungen:** Der gemeinsame Layouteditor bietet für
  Objekt-Relationsfelder eine Mehrfachauswahl vorhandener Objektklassen.
  Gespeicherte Namen und unbekannte Klassen bleiben sichtbar; eine leere
  Auswahl erlaubt alle Klassen. Bestandswerte werden beim Objektspeichern
  geprüft, nicht schon beim Ändern der Klassendefinition.
- **Gemischte Relationen (in Entwicklung):** `ReferenceInput` speichert
  typisierte Referenzen und akzeptiert bisherige Objekt-IDs. Auswahl und
  Drag-and-drop prüfen Ziele und Typfilter; die Prüfung von Bestandswerten
  bei Definitionsänderungen und die vollständige CMS-Integration sind offen.
  Asset-Felder nutzen denselben Eingabebaustein, speichern aber weiterhin
  Asset-IDs; ihre erlaubten Asset-Typen werden separat konfiguriert.
  Ungültige Feldsammlungen werden angezeigt und beim Speichern abgewiesen,
  statt ihren Inhalt still durch eine leere Sammlung zu ersetzen.
  Elementarten im Feldinspektor gruppieren ihre aufklappbaren Untertypen;
  beim Abwählen der letzten Elementart gilt wieder „alle erlaubt“.
- **Assets (`features/assets/AssetTab.tsx`):** Vorschau, Metadaten (alt/fokus),
  Bild bearbeiten (Crop/Resize/Fokus → neue Version), Versionen,
  Workflow, ElementExtras.
- **ElementExtras (`ElementExtras.tsx`):** gemeinsames Panel für alle
  drei Elementtypen: Eigenschaften (mit Vererbung), Tags,
  Notizen, Abhängigkeiten (Requires/Required-by mit Sprung zum
  Element), Zeitplan (Dokument/Objekt).

## 7. Dokument-Editor (Iframe)

Der Iframe lädt die echte serverseitige Vorschau; das Studio injiziert
Editier-Controls direkt in den DOM:

- Brick-Toolbar (Einfügen danach, Reihenfolge, Ausschneiden/Kopieren, Entfernen) und
  Brick-Feld-Widgets (Manifest-getrieben, `data-tonkago-*`-Marker).
- Ein manifestgesteuertes Einstellungsmodal bietet Select-, Asset-Ordner-
  und Thumbnail-Auswahl; die Vorschau wird nach dem Speichern aktualisiert.
- WYSIWYG-Editables erhalten eine Quill-artige Toolbar
  (`studio/wysiwyg.ts`) mit `document.execCommand`; der HTML-Output
  wird beim Speichern **serverseitig** durch den Allowlist-Sanitizer
  (`internal/core/htmlsan`) gereinigt.
- Die interne Zielauswahl für Rich-Text, Link- und Bild-Editables sowie
  Link-Felder von Bricks speichert Dokumentlinks als
  `/_tonkago/document/{id}` und Assetlinks als `/asset/{id}`. Die öffentliche
  Dokumentroute leitet nur veröffentlichte Ziele zur aktuellen,
  siteabhängigen URL weiter; bestehende URLs bleiben unverändert.
- AutoSave: debounced Draft-Save; der Server dedupliziert per
  Content-Hash. Save liest die Werte zum Save-Zeitpunkt aus dem
  Iframe-DOM (ReferenceCMS-Prinzip: Zustand im Iframe, Dirty-Flags im Studio).

## 8. Styling

SCSS mit Partials pro Komponente — siehe [docs/styles.md](styles.md).
Design-Tokens (`--tonkago-*`) leben in `_variables.scss` und sind an die
Logo-Palette angepasst (Espresso/Karamell/Amber).
