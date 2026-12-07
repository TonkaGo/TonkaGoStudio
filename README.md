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
Die Objekthistorie unterscheidet Systemaktionen von Benutzeraktionen und
unbekannten Autoren.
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
Für entsprechend konfigurierte Blocks öffnet das Zahnrad einen Dialog
für Select- und Asset-Ordner-Einstellungen. Ordnergalerien verwenden nur
direkt enthaltene Bilder; nach dem Speichern wird die Vorschau aktualisiert.
Die manuelle Bilderliste eines Galerie-Blocks lässt sich über die
Asset-Auswahl bearbeiten; ein gewählter Ordner hat Vorrang. Ungültige
bestehende Listen werden angezeigt, aber nicht überschrieben.
Überschrift, Rich-Text, Bildunterschrift und Linkbeschriftung der
Starter-Bricks lassen sich im gerenderten Layout bearbeiten. Bei Bildwechsel
bleiben Figure und andere Bilder erhalten; uneindeutige oder responsive
Bildvorschauen werden erst nach dem manuellen Speichern aktualisiert.
Andere und noch nicht gerenderte Blocks behalten ihre separaten Felder;
Brick-Templates können Textfelder für Inline-Bearbeitung markieren.
Input- und Textarea-Editables werden in der Vorschau an ihrer Position
mit nativen Textfeldern bearbeitet und übernehmen die Schrift des Layouts.
Input ist einzeilig, Textarea mehrzeilig; eingefügter Text bleibt unformatiert.
Textarea-Inhalt wird im Bearbeitungsmodus nur im Textfeld angezeigt;
Zeilenumbrüche bleiben auch auf der öffentlichen Seite erhalten.
Rich-Text-Änderungen werden sofort in den Dokumentzustand übernommen, auch
wenn direkt danach gespeichert oder der Bereich gewechselt wird. Der
bearbeitete Text erscheint dabei nicht zusätzlich als separate Vorschau.
Rich-Text-Editables übernehmen die Schrift und Farben des Seitenlayouts;
beim Fokus erscheint eine schwebende Formatierungsleiste.
Link-Beschriftungen werden direkt im dargestellten Link bearbeitet;
beim Fokus erscheinen Ziel und interne Auswahl schwebend, ohne das
Seitenlayout zu verschieben.
Bild-Editables behalten Bild, Bildunterschrift und Layoutklassen bei.
Alternativtext und Titel erscheinen beim Fokus schwebend;
ein neues Bild kann weiterhin aus dem Asset-Baum hineingezogen werden.
Das Template legt das Thumbnail fest und kann ein separates Link-Editable
um das Bild platzieren. Alte Bild-Links werden nicht mehr ausgegeben.
AutoSave, manuelles Speichern, Veröffentlichen und Wiederherstellen werden
pro Dokument nacheinander ausgeführt. Änderungen bleiben beim Wechsel zu
einem anderen Tab erhalten. Vor dem Wiederherstellen müssen geänderte
Dokumenteinstellungen gespeichert werden.
Auch beim Wechsel zwischen Bearbeitung und anderen Seitenbereichen bleibt
der Editor erhalten, damit noch nicht gespeicherte Inhalte sichtbar bleiben.
Der aktive Dokumenteditor füllt den verfügbaren Arbeitsbereich; seine
Aktionsleiste bleibt an dessen Unterkante.
Im Seitenbaum legt „Zur Startseite umwandeln“ für eine weitere Seite eine
eigene Site an, statt eine bestehende Startseite zu ersetzen. Hauptdomain,
zusätzliche Domains und eine optionale Standard-Startseite werden im selben
Dialog gepflegt. Fehlerseiten lassen sich aus dem Dokumentbaum hineinziehen
oder über die Dokumentauswahl setzen; Link-Dokumente bleiben innerhalb einer
Site relativ und nutzen für andere Sites deren Hauptdomain, sofern vorhanden.
Im Dokumenteditor können in Rich-Text und Link-Editables sowie
Link-Feldern von Bricks interne Dokumente und Assets ausgewählt werden.
Dokumentreferenzen speichern die ID und leiten auf die aktuelle URL weiter.
Vorhandene URLs werden nicht automatisch umgewandelt.
E-Mail-Dokumente können separate Templates aus `site/emails/` mit Editables
verwenden. Vor dem Versand müssen Links und Bildquellen aktuell absolute
URLs sein; relative Ziele werden nicht still verschickt. Newsletter-
Personalisierung, Abmeldung und Massenversand sind noch in Arbeit.
Bei fehlender SMTP-Empfangsbestätigung warnt das Studio vor einem
möglichen Duplikat; der Versandstatus wird im E-Mail-Log als unklar geführt.
Formular-Controller können veröffentlichte E-Mail-Dokumente über denselben
Dokumenttyp versenden; das E-Mail-Log zeigt dafür „System“ als Autor.
Das Skeleton-Kontaktbeispiel sendet derzeit keine E-Mail. Die Newsletter-
Warteschlange und der Massenversand fehlen noch.
Im Dokumenteditor lässt sich die rechte Einstellungsleiste einklappen;
die Symbole links neben dem Panel öffnen jeweils einen Abschnitt. Die
Block-Palette fügt Blöcke per Klick in den gewählten Bereich oder per
Drag-and-drop in der Vorschau hinzu. Die Dokumentaktionen liegen
am unteren Rand des Arbeitsbereichs. Die Tab-Leiste ist in allen Bereichen
randbündig; auch Assets, Objekte, Klassen und Feldsammlungen zeigen ihre
Aktionen am unteren Rand.
Die Dokument-Sprache wird aus den installierten Sprachen gewählt;
unbekannte bestehende Werte bleiben sichtbar. Fehler beim Laden werden
angezeigt und können erneut versucht werden.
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
    ├── tabs/                   # Editor-Tabs: Document, Asset, Object, Class (+ Layout-Designer), Grids, Verwaltungs-Tabs
    ├── ui/                     # ProfileMenu, SearchModal, ElementSelector, NotificationBell, Icons
    ├── ElementExtras.tsx       # Properties/Tags/Notizen/Abhängigkeiten/Zeitplan (alle drei Elementtypen)
    ├── useEditLock.ts          # Edit-Lock: Acquire beim ersten Edit, Renewal, Release beim Schließen
    ├── useStudioEvents.ts      # SSE (/admin/api/v1/events) → Tree-Refresh
    └── wysiwyg.ts              # Rich-Text-Editor-Bausteine für den Iframe-Layout-Editor
```

## Build & Auslieferung

- `bun run build` erzeugt `dist/` — der Core-Server liefert es unter
  `/admin` aus (`TONKAGO_ADMIN_DIST_DIR`, im Compose-Stack `/app/admin-dist`).
- Das Studio ist **kein** Teil des Core-Images per embed: der
  Docker-Build kompiliert das Studio aus dem Arbeitsverzeichnis
  (`Dockerfile`, Stage `studio-build`).

## Lizenz

MIT
