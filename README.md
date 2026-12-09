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
Bei bestehenden Objekten trennt die Abschnittsnavigation Bearbeitung,
Versionen, Eigenschaften, Zeitplan, Abhängigkeiten, Notizen, Tags und
Workflow. Klassendefinierte Tabs liegen im Bereich Bearbeiten.
Bestehende Objekte werden im Objektbaum umbenannt; ihr Schlüssel wird
nicht zusätzlich im Bearbeitungsformular angezeigt.
Beim Anlegen über das Baum-Kontextmenü ist die dort gewählte Klasse im
Dialog vorausgewählt.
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
Bedienicons in Studio und Dokumentvorschau verwenden die lokal
ausgelieferte Icon-Schrift; in der Vorschau übernehmen sie die
Textfarbe ihres jeweiligen Bedienelements.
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
Die Übersetzungsverwaltung gruppiert Texte nach Schlüssel und zeigt eine
Spalte pro Sprache. Texte lassen sich zellenweise bearbeiten; Sprachen
können ein- und ausgeblendet und Schlüssel gesucht werden. Löschen entfernt
nach Bestätigung alle Sprachversionen des Schlüssels.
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

MIT
