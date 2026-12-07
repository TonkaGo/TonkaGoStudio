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

- **Dokumente (`tabs/DocumentTab.tsx`):** Abschnitts-Navigation (Edit/
  Preview/Eigenschaften/Versionen/Extras/Workflow), Einstellungs-Sidebar,
  einklappbare Sidebar mit links angeordneter Symbolleiste, einem aktiven
  Abschnitt und einer Block-Palette für Klick und Drag-and-drop sowie
  randbündige Aktionsleiste,
  Sprachauswahl aus installierten Sprachen mit Erhalt unbekannter Werte
  und expliziter Fehlerbehandlung,
  **Iframe-Layout-Editor** (`IframeLayoutEditor.tsx`): rendert
  `/documents/{id}/preview` same-origin und injiziert pro Area eine
  Brick-Toolbar, pro Brick Feld-Widgets (inkl. WYSIWYG via `wysiwyg.ts`)
  und pro Editable-Marker Inline-Controls; Struktur-Änderungen mutieren
  den Iframe-DOM direkt. Rich-Text-Eingaben aktualisieren den Tab-Zustand
  sofort; nur der anschließende AutoSave wird verzögert. Der Editor ersetzt
  die gerenderte Rich-Text-Platzierung, statt sie doppelt anzuzeigen.
  Draft/AutoSave (Debounce → `POST /save`),
  Publish/Unpublish, Versions-Panel (Restore), Translations-Panel.
  Der Bearbeitungsbereich bleibt bei einem Abschnittswechsel gemountet;
  sein versteckter Iframe wird nicht durch ältere Vorschau-Daten ersetzt.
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
  Newsletter-Queue sind offen. Eine fehlende SMTP-Bestätigung wird als
  unklarer Versand im E-Mail-Log angezeigt; beim manuellen Versand warnt
  die API vor möglichen Duplikaten durch einen erneuten Versuch.
- **Objekte (`tabs/ObjectTab.tsx`):** Formular aus der
  Klassendefinition (inkl. lokalisierte Felder mit Sprach-Chips,
  Field-Collection-Editor). Die gemeinsame Abschnittsnavigation trennt
  Bearbeitung, Versionen, ElementExtras und Workflow; die Tabs des
  Klassenlayouts bleiben innerhalb der Bearbeitung. Optimistic Locking
  (`base_version`), Publish/Unpublish und Restore. Die Versionshistorie
  zeigt Systemaktionen getrennt von Benutzeraktionen und unbekannten Autoren.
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
- **Assets (`tabs/AssetTab.tsx`):** Vorschau, Metadaten (alt/fokus),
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
  Opt-in-Markierungen `data-tonkago-brick-field` platzieren Input, Textarea
  oder WYSIWYG direkt im Layout. Ohne eindeutige Markierung oder für andere
  Feldtypen bleiben die separaten Widgets erhalten; neu eingefügte Blocks
  erhalten Inline-Markierungen erst nach Aktualisierung der Vorschau.
  Link-Beschriftungen im Starterset bleiben während der Bearbeitung ohne
  Navigation; das Ziel wird separat gewählt. Beim Bildwechsel aktualisiert
  der Editor ein eindeutig markiertes Bild oder ein einzelnes unmarkiertes
  Bild. Uneindeutige und responsive Bildplätze bleiben unverändert und
  erhalten einen Hinweis auf die Aktualisierung nach manuellem Speichern.
- Konfiguriert das Manifest `settings`, öffnet die Toolbar einen separaten
  Dialog für Select- und Asset-Ordner-Werte. Die Ordnerauswahl prüft den
  Zieltyp und den Zugriff; der Server prüft Einstellungen erneut beim
  Speichern, Veröffentlichen und Wiederherstellen.
- Für `assetlist`-Felder öffnet der Iframe-Editor eine separate Auswahl
  mit dem gemeinsamen `ReferenceInput`. Arrays und ältere kommaseparierte
  Werte bleiben lesbar, Änderungen werden als ID-Array übernommen.
  Ungültige Listen bleiben unverändert. Im Galerie-Starterblock sind neue
  Auswahlen auf Bilder beschränkt; ein Ordner hat weiterhin Vorrang.
- Input- und Textarea-Marker erhalten native Textfelder innerhalb der
  gerenderten Platzierung (`studio/inlineEditable.ts`). Sie erben die
  Schrift des Layouts, melden Textänderungen an den Dokumentzustand und
  passen ihre Größe an den Inhalt beziehungsweise die verfügbare Breite an.
  Textarea-Marker sind auch innerhalb eines Absatzes gültiges HTML; das
  Bearbeitungsfeld ersetzt den Vorschautext. Vorschau und öffentliche Seite
  zeigen Zeilenumbrüche als `<br>`, wobei der Core Text escaped.
- Dokument-Tabs bleiben beim Tabwechsel gemountet. Eine Warteschlange
  serialisiert AutoSave und manuelle Schreibaktionen; neuere Eingaben werden
  nicht durch den Abschluss älterer Schreibvorgänge als gespeichert markiert
  oder durch einen anschließenden Reload überschrieben. Ungespeicherte
  Dokumenteinstellungen verhindern das Wiederherstellen einer Version.
  Der sichtbare Tab-Container füllt den Arbeitsbereich als Flex-Element;
  ausgeblendete Dokument-Tabs nehmen keinen Platz ein.
- WYSIWYG-Editables erhalten eine Quill-artige Toolbar
  (`studio/wysiwyg.ts`) mit `document.execCommand`. Template-Editables
  übernehmen Schrift, Farbe und Absatzabstände aus dem Seitenlayout; ihre
  schwebende Toolbar erscheint beim Fokus und folgt im Tastaturpfad auf das
  Eingabefeld. Markierte Brick-Felder nutzen denselben Inline-Editor,
  nicht markierte die bisherige Editor-Darstellung.
  Der HTML-Output wird beim Speichern **serverseitig** durch den
  Allowlist-Sanitizer (`internal/core/htmlsan`) gereinigt.
- Die interne Zielauswahl für Rich-Text und Link-Editables sowie
  Link-Felder von Bricks speichert Dokumentlinks als
  `/_tonkago/document/{id}` und Assetlinks als `/asset/{id}`. Die öffentliche
  Dokumentroute leitet nur veröffentlichte Ziele zur aktuellen,
  siteabhängigen URL weiter; bestehende URLs bleiben unverändert.
- Template-Link-Editables behalten den gerenderten Link samt Layoutklassen.
  Seine Beschriftung wird einzeilig direkt im Link bearbeitet; Ziel und
  interne Auswahl erscheinen beim Fokus in einer schwebenden Leiste. Im
  Editor führt der Link nicht zur Navigation. Im Template kann der Link
  stattdessen ein separates Bild-Editable umschließen.
- Bild-Editables behalten das gerenderte Figure, einschließlich Thumbnail,
  Bildunterschrift und Klassen. Ein fokussierbarer Bildbereich bietet
  schwebende Felder für Alt-Text und Titel sowie ein Drop-Ziel für
  Bild-Assets. Einstellungen aktualisieren das vorhandene Bild ohne
  Neuaufbau; weitere gespeicherte Bilddaten bleiben erhalten. Die Thumbnail-
  Vorgabe stammt aus dem Template und wird in der Vorschau mit den
  Asset-Leserechten abgerufen. Früher gespeicherte Bild-Links werden nicht
  mehr ausgegeben.
- AutoSave: Eingaben aktualisieren den Tab-Zustand; der Draft-Save wird
  verzögert und der Server dedupliziert per Content-Hash.

## 8. Styling

SCSS mit Partials pro Komponente — siehe [docs/styles.md](styles.md).
Design-Tokens (`--tonkago-*`) leben in `_variables.scss` und sind an die
Logo-Palette angepasst (Espresso/Karamell/Amber).
