# TonkaGo-Studio

React-SPA für das TonkaGo-CMS: Dokumenten-, Asset- und Objektverwaltung
im Mehrfenster-Workspace. Das Studio ist ein **Submodule des Cores** und
wird von `tonkago serve` unter `/admin` ausgeliefert
(`TONKAGO_ADMIN_DIST_DIR`).

## Schnellstart (Entwicklung)

```bash
bun install
bun run dev        # Vite-Dev-Server, http://localhost:5173
bun run codegen    # openapi-typescript: ../openapi/admin-v1.yaml → src/api/schema.d.ts
bun run typecheck  # tsc --noEmit
bun run build      # tsc --noEmit + Vite-Produktionsbuild nach dist/
```

Der Dev-Server erwartet einen laufenden Core (`tonkago serve`); alle
API-Aufrufe gehen an `/admin/api/v1` (Vite-Proxy bzw. `VITE_API_BASE_URL`).
Der Systemeinstellungsschalter für AutoSave betrifft Seiten und Snippets;
aktiviertes AutoSave schreibt periodisch in den privaten Entwurf des
Benutzers (`version_drafts`), ohne Versionen anzulegen. Entwurf speichern
oder Veröffentlichen erzeugt die Version und verwirft den eigenen Entwurf;
beim Öffnen wird ein abweichender Entwurf zum Fortsetzen oder Verwerfen
angeboten. Der Rollout ist gemeinsam mit Migration 0046 ausstehend.
Studio-Dialoge verwenden einen gemeinsamen Rahmen mit Titel, Schließen,
Inhalt und optionalen Aktionen im Footer. Verschachtelte Auswahldialoge
und Bestätigungen behalten ihre eigene Bedienung.
Template-Übersetzungen liegen im Core-Namensraum `.Doc.Translation`;
die Studio-Oberfläche nutzt weiterhin ihren eigenen Übersetzungsbereich.
Im Arbeitsstand verwenden Profil und Studio-Übersetzungsverwaltung die
CMS-Sprachen unabhängig von den Seitensprachen. Die Kataloginstallation
und vollständige Übersetzungen sind noch nicht verfügbar.
Bei bestehenden Objekten trennt die Abschnittsnavigation Bearbeitung,
Versionen, Eigenschaften, Zeitplan, Abhängigkeiten, Notizen, Tags und
Workflow. Klassendefinierte Tabs liegen im Bereich Bearbeiten.
Bestehende Objekte werden im Objektbaum umbenannt; ihr Schlüssel wird
nicht zusätzlich im Bearbeitungsformular angezeigt.
Beim Anlegen über das Baum-Kontextmenü ist die dort gewählte Klasse im
Dialog vorausgewählt.
Der Klasseneditor bietet das vorbereitete Feld `allow_inheritance` an.
Die weiteren Bedienelemente für vererbende Objekte sind im Arbeitsstand,
aber noch nicht freigegeben oder vollständig geprüft. Während laufender
Schreibvorgänge sind ihre Standard-Feldeingaben vorübergehend gesperrt.
Die generierten API-Typen enthalten den experimentellen Objekt-PATCH für
explizite Overrides; die Core-Freigabesperre bleibt bestehen.
Das Objekt-Grid berücksichtigt geerbte Arbeitswerte bei Suche und Sortierung
und blendet Objekte ohne Leserecht auf ihre Elternkette aus.
Mehrfachauswahlwerte werden als Liste gespeichert, auch wenn Optionen Kommas
enthalten. Lokalisierte Feldsammlungen und Mehrfachauswahlen behalten ihre
strukturierten Werte beim Speichern.
Die Seiten-, Asset- und Objektbäume zeigen verschachtelte Einträge mit
Verbindungslinien mittig unter den Ausklapppfeilen. Auf der ersten
Eintragsebene entfallen Linie und zusätzlicher Einzug. E-Mail-Dokumente
tragen ein Briefumschlag-Symbol.
Die Baumabschnitte bleiben immer geöffnet; ihre obersten Knoten haben
keinen Ausklapppfeil und keinen Einzug.
Das Logo steht oben in der linken Icon-Leiste. Das Profilmenü darunter
bietet die Bearbeitung eigener Profildaten und des Passworts sowie Abmelden.
Ein Passwortwechsel erneuert die aktuelle Session; andere bestehende
Sessions bleiben bestehen. Die Blockleiste im Dokumenteditor erlaubt das
Einfügen nach einem Block sowie Verschieben, Kopieren und Ausschneiden.
Im Seitenbaum legt „Zur Startseite umwandeln“ für eine weitere Seite eine
eigene Site an, statt eine bestehende Startseite zu ersetzen. Hauptdomain,
zusätzliche Domains und eine optionale Standard-Startseite werden im selben
Dialog gepflegt. Fehlerseiten lassen sich aus dem Dokumentbaum hineinziehen
oder über die Dokumentauswahl setzen; Link-Dokumente bleiben innerhalb einer
Site relativ und nutzen für andere Sites deren Hauptdomain, sofern vorhanden.
Im Dokumenteditor können in Rich-Text, Link- und Bild-Editables sowie
Link-Feldern von Bricks interne Dokumente und Assets ausgewählt werden.
Bild-Editables und Bild-Bricks verwenden denselben Bild-Handler und
unterstützen Zuschneiden, Marker/Hotspots, Öffnen und Auffinden von Assets
sowie Upload. Ohne konfiguriertes Upload-Ziel erstellt Studio den Ordner
`uploads` im Asset-Wurzelverzeichnis; ein Bild-Brick kann dafür einen
Asset-Ordner festlegen. Leere Bildfelder zeigen im Editmode eine mindestens
240 × 160 Pixel große Drop-Fläche. Nach Bildauswahl oder Drop wird sie sofort
durch die Vorschau ersetzt und das Bildmenü aktualisiert; beim Leeren
erscheint sie erneut.
Der Bild-Brick übergibt seinen Upload-Ordner im Template ausdrücklich an
das gemeinsame Image-Editable; gespeicherte Daten allein setzen kein
Upload-Ziel. Änderungen der Brick-Einstellungen werden nach dem Speichern
in der neu gerenderten Vorschau wirksam.
Die gemeinsame Elementauswahl filtert Baum und Suche nach konfigurierten
Arten, Untertypen und Objektklassen. Nicht auswählbare Ordner bleiben zur
Navigation sichtbar. Brick-Einstellungen können auch gemischte Elementarten
zulassen; die endgültige Prüfung erfolgt zusätzlich im Core.
Bedienicons in Studio und Dokumentvorschau verwenden die lokal
ausgelieferte Icon-Schrift; in der Vorschau übernehmen sie die
Textfarbe ihres jeweiligen Bedienelements.
Funktionen aus Verwaltung und Plugins/Modulen lassen sich im
Verwaltungs-Menü per Rechtsklick „An Sidebar anheften“ an die linke
Icon-Rail pinnen (gespeicherte Reihenfolge, Ziehen zum Umsortieren,
Rechtsklick mit Nach oben/unten und „Von Sidebar lösen“). Die Liste
ist pro Benutzer im Profil gespeichert (`rail_pinned`, API
`PUT /auth/me/rail`) und folgt den Rechten des Benutzers.
Die Anmeldeseite zeigt statt des Texttitels das Tonka-Logo.
Input, Textarea und WYSIWYG werden direkt
an ihrer Position in der Vorschau bearbeitet. WYSIWYG verwendet das
Template-Element und dessen Stil; die Formatierungsleiste erscheint bei
Fokus nahe am Textfeld und ist mit Alt+F10 erreichbar (Escape führt zum Text
zurück). Je nach verfügbarem Platz erscheint sie ober- oder unterhalb und
passt sich der Feldbreite an.
Neu eingefügte Bricks werden ohne vorheriges Speichern serverseitig für
die Vorschau gerendert und erhalten ihre vorgesehenen Editable-Controls.
Fehler beim Rendern werden direkt am Block angezeigt.
Seitentemplates und Brick-Manifeste können die Toolbar je WYSIWYG-Feld
einschränken; ohne Konfiguration bleibt sie vollständig. Eine leere Liste
blendet sie aus. Details und Funktionsnamen stehen in `docs/editables.md` des
Core-Repos; die HTML-Allowlist bleibt unabhängig davon wirksam.
Einfügen über die Zwischenablage übernimmt im Inline-Modus aus
Sicherheitsgründen nur Text; Drag-and-drop von Inhalt ist dort noch nicht
verfügbar. AutoSave, manuelles Speichern, Veröffentlichen und Wiederherstellen
werden pro offenem Dokument serialisiert. Ungespeicherte Dokument-Tabs bleiben
bei Tabwechseln erhalten; bei ungespeicherten Änderungen warnt der Browser vor
dem Verlassen der Seite. Gleichzeitige Bearbeitung in mehreren Browsern und
ein Abbruch während eines bereits gestarteten Server-Requests sind damit
nicht transaktional abgesichert.
Editor und Vorschau verwenden denselben gespeicherten Arbeitsstand, auch wenn
dieser absichtlich keine Editables enthält. Neue Dokumentversionen erhalten
die Editable-Typen; alte Versionen ohne Typen können nicht sicher
wiederhergestellt werden.
Weitere Studio-Bausteine für Checkboxen, Tabellen und andere Editable-Arten
sind vorhanden, aber die entsprechenden Template-Methoden und die
dazugehörige vollständige Core-Integration fehlen in diesem Core-Stand.
Bilder können auch über die Asset-Auswahl gewählt werden. Der isolierte
Browser-Harness unter `/admin/tests/editables-browser.html` prüft Bild-,
Link- und Richtext-Editables in Area-Bricks sowie den Daten-Roundtrip.
Den isolierten WYSIWYG-Browsertest kann man bei laufendem Studio-Dev-Server
unter `/admin/tests/wysiwyg-browser.html` mit „Tests ausführen“ starten.
Dokumentreferenzen speichern die ID und leiten auf die aktuelle URL weiter.
Vorhandene URLs werden nicht automatisch umgewandelt.
E-Mail-Dokumente können separate Templates aus `site/emails/` mit Editables
verwenden. Vor dem Versand müssen Links und Bildquellen aktuell absolute
URLs sein; relative Ziele werden nicht still verschickt. Newsletter-
Personalisierung, Abmeldung und Massenversand sind noch in Arbeit.
Für Kontaktformulare mit MVC-Controllern im Skeleton und Newsletter ist
derselbe E-Mail-Dokumenttyp vorgesehen; eine Formularanbindung fehlt noch.
Im Dokumenteditor lässt sich die rechte Einstellungsleiste einklappen;
die Symbole links neben dem Panel öffnen jeweils einen Abschnitt. Die
Block-Palette fügt Blöcke per Klick in den gewählten Bereich oder per
Drag-and-drop in der Vorschau hinzu. Die Dokumentaktionen liegen
am unteren Rand des Arbeitsbereichs. Die Tab-Leiste ist in allen Bereichen
randbündig; auch Assets, Objekte, Klassen und Feldsammlungen zeigen ihre
Aktionen am unteren Rand.
Die Übersetzungsverwaltung gruppiert Texte je Bereich nach Schlüssel und
zeigt eine Spalte pro Sprache. `messages`, `studio` und Bundle-Bereiche
sind getrennt auswählbar. Texte lassen sich zellenweise bearbeiten;
Sprachen können ein- und ausgeblendet und Schlüssel gesucht werden. Löschen
entfernt nach Bestätigung alle Sprachversionen im gewählten Bereich.
CSV- und XLIFF-Dateien tragen den exportierten Bereich.
Der Thumbnail-Editor bietet eine geordnete Liste von Bildtransformationen,
zusätzliche Ausgabeformate, responsive Media-Query-Varianten sowie Optionen
für Farbprofile, Metadaten, Cropbox, Animation, SVG-Rasterung und Download.
Responsive Varianten werden über sortierbare Media-Query-Tabs mit
Geräte-Presets gewählt. Größe und Zuschnitt werden pro Variante über
Transformationen festgelegt; ohne Schritte bleibt bei 1× die Originalgröße
erhalten. Qualität, Pixeldichte und die weiteren erweiterten Bildoptionen
gelten für alle Varianten. Bisherige Größen-/Moduseinstellungen werden beim
Laden im Editor in Transformationen überführt; alte variantenbezogene
Overrides globaler Optionen entfallen. Die Umstellung wird erst beim
Speichern übernommen und kann Größe oder Ausschnitt ändern. Die Tab-Leiste
nutzt die wiederverwendbare `SectionSubnav`-Komponente.
SVG-Uploads werden vor Speicherung bereinigt; Rasterung ist per
`rsvg-convert` begrenzt. AVIF-Ausgabe setzt `avifenc`, ICC-Verarbeitung
ImageMagick und Metadaten-Erhalt `exiftool` im Core voraus. AVIF-Eingaben
werden noch nicht unterstützt.
Im Klassen- und Feldsammlungseditor öffnet ein Klick auf den Wurzelknoten
die Grundeinstellungen; dessen Kontextmenü dient zum Anlegen von Elementen.
Feldtypen werden über das Kontextmenü des jeweiligen Feldes umgewandelt.
Bei Objekt-Relationsfeldern werden erlaubte Klassen aus vorhandenen Klassen
ausgewählt; eine leere Auswahl erlaubt alle Objektklassen. Änderungen der
Einschränkung prüfen Bestandswerte derzeit erst beim nächsten Objektspeichern.
Gemischte Relationen und Asset-Felder mit auswählbaren Untertypen sind
lokal als Zwischenstand verfügbar. Die Prüfung bestehender Werte vor
Änderungen an Einschränkungen und die vollständige Integration fehlen noch.
Im Relationsfeld werden Untertypen über die jeweilige Elementart
aufgeklappt. Sind alle oder keine Elementarten ausgewählt, sind alle erlaubt.

## Dokumentation

| Dokument | Inhalt |
|---|---|
| [docs/architecture.md](docs/architecture.md) | SPA-Architektur: Layout, Routing/URL-Sync, Stores, API-Layer, Editier-Flows |
| [docs/styles.md](docs/styles.md) | SCSS-Struktur (Partials pro Komponente), Design-Tokens, Palette |
| [docs/conventions.md](docs/conventions.md) | Konventionen: TS/React-Muster, API-Wrapper, Doku-Pflege |

## Projektstruktur

```
src/
├── api/            # typisierte API-Wrapper + OpenAPI-Schema (client.ts = Zentrale)
├── main.tsx        # Entry: BrowserRouter, /login → LoginView, /* → AuthGuard + StudioLayout
└── studio/
    ├── StudioLayout.tsx        # Icon-Rail mit Logo und Profil, Sidebar, Workspace, Search-Modal
    ├── auth/authStore.ts       # Session-State + CSRF-Token, Login/Logout
    ├── workspace/              # Mehrfenster-System: tabsStore (Zustand) + tabRoutes (URL-Sync) + WorkspaceTabs (Rendern)
    ├── tree/                   # Dokument-/Asset-/Objekt-Bäume (lazy, Drag&Drop, Kontextmenüs)
    ├── features/               # Fachbereiche: documents, assets, objects, schema, thumbnails,
    │                           # translations und administration; zugehörige Editor-Bausteine
    ├── shared/                 # fachbereichsübergreifende Hilfsfunktionen und WorkflowStatus
    ├── ui/                     # wiederverwendbare UI-Bausteine, Dialoge und Icons
    ├── ElementExtras.tsx       # Properties/Tags/Notizen/Abhängigkeiten/Zeitplan (alle drei Elementtypen)
    ├── useEditLock.ts          # Edit-Lock: Acquire beim ersten Edit, Renewal, Release beim Schließen
    ├── useStudioEvents.ts      # SSE (/admin/api/v1/events) → Tree-Refresh
    └── wysiwyg.ts              # Rich-Text-Editor-Bausteine für den Iframe-Layout-Editor
```

Kompilierte Bundles können eigene Menüpunkte und Plugin-Tabs registrieren.
Neben Iframe-Seiten unterstützen native Studio-Module eigene React-Inhalte.
Sie können über `sdk.SectionSubnav` und `sdk.useState` selbst verwaltete
Untertabs mit der gemeinsamen Studio-Tab-Leiste aufbauen; bestehende
Iframe-Seiten bleiben unverändert. Ein nativer Menüeintrag kann die
Iframe-Navigation seines Bundles ersetzen; falls das Modul nicht lädt,
bleibt die Iframe-Navigation verfügbar. Details stehen in `docs/bundles.md`
des Core-Repositories.

Plugins können optional einen eigenen Button in der linken Icon-Leiste
registrieren, der ihren Arbeitsbereich direkt öffnet. Ohne geladenes natives
Modul bleibt ein entsprechend markierter Iframe-Eintrag als Rückfall nutzbar.

## Build & Auslieferung

- `bun run build` erzeugt `dist/` — der Core-Server liefert es unter
  `/admin` aus (`TONKAGO_ADMIN_DIST_DIR`, im Compose-Stack `/app/admin-dist`).
- Das Studio ist **kein** Teil des Core-Images per embed: der
  Docker-Build kompiliert das Studio aus dem Arbeitsverzeichnis
  (`Dockerfile`, Stage `studio-build`).

## Lizenz

PolyForm Shield 1.0.0 – siehe [LICENSE](LICENSE). Der Name "TonkaGo" ist Marke, siehe [TRADEMARK.md](TRADEMARK.md).
