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
- **Dialoge:** `studio/ui/Modal.tsx` stellt den gemeinsamen Rahmen mit
  Header, scrollbarem Inhalt und optionalem Footer bereit. Portale erlauben
  verschachtelte Dialoge; Escape und Tab gelten jeweils nur für den
  obersten Dialog, beim Schließen kehrt der Fokus zurück. `ModalHost`
  verwaltet weiterhin die Warteschlange für Alert, Confirm und Prompt.
  Iframe-Plugins verwalten ihre eigenen Dialoge.
- **AutoSave:** `documents.autosave_enabled` steuert das Dokument-AutoSave
  für Seiten und Snippets; standardmäßig ist er aktiv. Bei
  fehlgeschlagener Einstellungsabfrage wird nicht automatisch gespeichert
  und ein Fehler angezeigt. AutoSave schreibt periodisch in den privaten
  Entwurf (`PUT /documents/{id}/draft` → `version_drafts`, ein Entwurf je
  Dokument und Benutzer, ohne Version und ohne Save-Hooks). Explizites
  Speichern, Veröffentlichen und Wiederherstellen verwerfen den eigenen,
  nicht neueren Entwurf bedingungsweise anhand der Versionszeit; ein
  paralleler neuerer Entwurf bleibt erhalten. Dokumentdetail und
  Editmode-Vorschau überlagern den eigenen Entwurf (Name-basiert, Typen
  der Arbeitskette bleiben); ein abweichender Entwurf wird beim Öffnen im
  Dialog zum Fortsetzen oder Verwerfen angeboten. Der Rollout ist
  gemeinsam mit Migration 0046 ausstehend.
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
- **Objektvererbung (Arbeitsstand):** `ClassTab` bietet das Opt-in
  `allow_inheritance`. Baum und Objekteditor enthalten eine noch nicht
  freigegebene Integration für vererbende Kinder: effektive Werte,
  Herkunft sowie explizite feld- und sprachweise Überschreibungen. Der
  Schreibpfad übermittelt nur eigene Werte; während des Speicherns und
  Neuladens sind Standard-Feldeingaben gesperrt, damit spätere Eingaben
  nicht überschrieben werden. Die generierten API-Typen enthalten auch
  den experimentellen Objekt-PATCH: Bei aktivierter Vererbung ändert er
  eigene Overrides, wobei `null` einen Wert ausdrücklich leert.
  Vererbende Objekte sind im Baum nicht ziehbar. Ihre Kontextmenü-
  Sortierung schreibt die vollständige Geschwisterreihenfolge unter
  demselben Elternobjekt und kann den Vererbungs-Elternbezug nicht ändern.
  Das Objekt-Grid zeigt effektive gespeicherte Arbeitswerte; Suche und
  Sortierung erfolgen vor der Pagination auf diesen Werten. Ohne Leserecht
  auf einen Vorfahren wird das vererbende Objekt nicht aufgeführt.
  Mehrfachauswahlen verwenden im Editor und in der Payload strukturierte
  Listen statt kommagetrennter Zeichenketten; lokalisierte Feldsammlungen
  und Mehrfachauswahlen werden auch beim regulären Speichern je Sprache
  strukturiert übermittelt. Datum mit Zeit und Uhrzeit verwenden ihre
  jeweiligen nativen Eingabetypen.
  Feldänderungen an Klassen mit vererbenden
  Objekten werden serverseitig bis zur vollständigen Datenmigration
  abgewiesen. Löschschutz, Schemaänderungen
  und die vollständige Browserprüfung bleiben vor der Freigabe offen.
  Automatik und Darstellung: Das Anlegen eines Objekts unter einem
  Objekt-Elternknoten derselben Klasse erbt automatisch, wenn die Klasse
  `allow_inheritance` setzt (Regular-Create-Pfad, Overrides only); der
  Anlagedialog zeigt einen Hinweis, wenn die gewählte Klasse der
  Elternklasse entspricht. Im Editor sind geerbte Werte ausgegraut-kursiv
  (`.field-inherited`), eigene Werte erhalten ein X in der Feldzeile
  (`.inheritance-restore`), das die Vererbung wiederherstellt; der
  Objektbaum markiert vererbende Kinder mit `subdirectory_arrow_left`
  (`.tree-inherited-icon`). Der isolierte Browserlauf liegt unter
  `tests/object-inheritance-ui-browser.html`.
- **Erweiterungen:** Kompilierte Bundles liefern Navigationseinträge und
  eigene Workspace-Tabs als native Studio-Module oder mit sandboxed Iframe. Die Studio-URL
  `/admin/plugin-view/<bundle>/<unterseite>` ist von der tatsächlichen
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
  Richtext-Bricks sind direkt als WYSIWYG editierbar.
  Die optionale WYSIWYG-Toolbar-Konfiguration kommt bei Seiten aus dem
  Editmode-Marker und bei Bricks aus dem Feldmanifest; der gemeinsame
  Inline-Editor filtert damit seine Bedienelemente. Ungültige Konfiguration
  wird im Iframe gemeldet; der serverseitige Sanitizer bleibt unabhängig.
  Bild-Editables übernehmen Alt-Text und Titel aus den Asset-Metadaten, sofern kein
  Editable-Alt-Text gesetzt ist. Seitenbilder und Bild-Bricks laufen durch
  denselben Image-Editable-Handler: Asset-Suche, Zuschnitt, Marker/Hotspots,
  Asset-Tab, Baumposition, Upload und Leeren. Uploads verwenden den
  im Editable-Marker ausdrücklich konfigurierten Ordner oder den automatisch angelegten Asset-Root-Ordner
  `uploads`. Leere Bild-Editables stellen im Editmode eine mindestens
  240 × 160 Pixel große Drop-Fläche bereit. Der Asset-Baum expandiert den
  Pfad und hebt das Ziel beim „Im Baum“-Befehl hervor. Im Inline-Modus wird ausschließlich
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
  Weitere Studio-Widgets sind teilweise vorbereitet, aber die entsprechenden
  Template-Methoden und vollständigen Core-Schreibpfade fehlen in diesem
  Core-Stand. Die verfügbare Schnittstelle dokumentiert der Core in
  `docs/editables.md`.
  Tabellenlöschungen nutzen den gemeinsamen Bestätigungsdialog. Die
  Bildauswahl prüft den Asset-Typ vor Übernahme und hält den Dialog bei
  einem Fehler geöffnet.
- **`ActionFooter`** vereinheitlicht die Aktionsleisten von Dokumenten,
  Assets, Objekten, Klassen und Feldsammlungen. Links stehen immer Neu laden,
  das Menü „Mehr“ und der Pfad, rechts Entwurf speichern und Veröffentlichen.
- **`SettingsSidebar`** ist die rechte Seitenleiste aller Editoren. Ihre Breite
  ändert `SidebarResizer` (Ziehen, Pfeiltasten, Doppelklick = Standard); sie gilt
  für alle Leisten und liegt pro Browser in `localStorage`
  (`ui/sidebarWidth.ts`, CSS-Variable `--studio-sidebar-width`). Der Elementbaum
  (`.studio-tree`) nutzt denselben Griff mit `treeWidth` und `--studio-tree-width`.
- **`ModalHost`** hält den Tastaturfokus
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

- **Übersetzungen (`features/translations/TranslationsTab.tsx`):** Texte
  werden je Bereich nach Schlüssel gruppiert und je Sprache in einer
  bearbeitbaren Tabellenspalte angezeigt. `messages`, `studio` und
  vorhandene oder neue Bundle-Bereiche sind wählbar. Import und Export
  beziehen sich auf den gewählten Bereich; das bestätigte Löschen betrifft
  alle Sprachen des Schlüssels innerhalb dieses Bereichs. Objekt-Layouts
  lesen ihre Beschriftungen aus `studio`.
- **Dokumente (`features/documents/DocumentTab.tsx`):** Abschnitts-Navigation (Edit/
  Preview/Eigenschaften/Versionen/Extras/Workflow), Einstellungs-Sidebar,
  einklappbare Sidebar mit links angeordneter Symbolleiste, einem aktiven
  Abschnitt und einer Block-Palette für Klick und Drag-and-drop sowie
  randbündige Aktionsleiste,
  **Iframe-Layout-Editor** (`IframeLayoutEditor.tsx`): rendert
  `/documents/{id}/preview` same-origin und injiziert pro Area eine
  Brick-Toolbar, pro Brick Feld-Widgets (inkl. WYSIWYG via `wysiwyg.ts`)
  und pro Editable-Marker Inline-Controls; Struktur-Änderungen mutieren
  den Iframe-DOM direkt. Draft/AutoSave (Debounce → `PUT /draft`),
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
  geprüft, nicht schon beim Ändern der Klassendefinition. Mehrfach-Asset-
  und Mehrfach-Relationsfelder verwenden den Referenz-Editor; nur echte
  Feldsammlungen verwenden den Feldsammlungs-Editor.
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
- Ein manifestgesteuertes Einstellungsmodal bietet Select-, Asset-Ordner-,
  Thumbnail- und gemischte Elementauswahl. Der Selektor filtert Baum und
  Suche nach Elementart, Untertyp und Objektklasse; Navigationsordner bleiben
  sichtbar. Der Core prüft Ziele und Rechte erneut beim Speichern,
  Veröffentlichen und Wiederherstellen. Die Vorschau wird nach dem Speichern
  aktualisiert.
- WYSIWYG-Editables erhalten eine Quill-artige Toolbar
  (`studio/wysiwyg.ts`) nahe dem aktiven Textfeld, ober- oder unterhalb
  abhängig vom Platz im Vorschau-Iframe und auf dessen Breite begrenzt.
  Sie passt sich der Feldbreite an und folgt Scrollen und
  Größenänderungen. Die Toolbar verwendet `document.execCommand`; der HTML-Output
  wird beim Speichern **serverseitig** durch den Allowlist-Sanitizer
  (`internal/core/htmlsan`) gereinigt.
- Neu eingefügte und kopierte Bricks erhalten ihr HTML asynchron über die
  CSRF-geschützte serverseitige Brick-Vorschau. Marker werden anschließend
  mit denselben Editoren wie gespeicherte Bricks verbunden; Fehler erscheinen
  am Block. In der Zwischenzeit geänderte Daten werden erneut gerendert.
- Bildauswahl, Drop und Leeren aktualisieren Platzhalter, Vorschau und
  kontextabhängige Menüaktionen unmittelbar im gemeinsamen Bild-Handler.
- Die interne Zielauswahl für Rich-Text, Link- und Bild-Editables sowie
  Link-Felder von Bricks speichert Dokumentlinks als
  `/_tonkago/document/{id}` und Assetlinks als `/asset/{id}`. Die öffentliche
  Dokumentroute leitet nur veröffentlichte Ziele zur aktuellen,
  siteabhängigen URL weiter; bestehende URLs bleiben unverändert.
- AutoSave: debounced Draft-Write in den privaten Entwurf; explizites
  Speichern erzeugt die Version (Deduplizierung per Content-Hash) und
 liest die Werte zum Save-Zeitpunkt aus dem Iframe-DOM (Editor-Prinzip:
  Zustand im Iframe, Dirty-Flags im Studio).

## 8. Styling

SCSS mit Partials pro Komponente — siehe [docs/styles.md](styles.md).
Design-Tokens (`--tonkago-*`) leben in `_variables.scss` und sind an die
Logo-Palette angepasst (Espresso/Karamell/Amber).
