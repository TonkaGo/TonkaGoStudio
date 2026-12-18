# TonkaGo Studio

Die Bearbeitungsoberfläche des CMS [TonkaGo](https://github.com/TonkaGo/TonkaGoCore):
Seiten direkt in der Vorschau bearbeiten, Medien verwalten, strukturierte Daten
pflegen. Alles in einem Fenster mit Tabs.

![Seite im Dokumenteditor: links der Seitenbaum, in der Mitte die Seite, rechts die Einstellungen](docs/images/dokument-editor.png)

**Inhalt:** [Loslegen](#loslegen) · [Anleitung](#anleitung) ·
[Tastenkürzel](#tastenkürzel) · [Häufige Fragen](#häufige-fragen) ·
[Entwicklung](#entwicklung) · [Erweitern mit Bundles](#erweitern-mit-bundles) ·
[Dokumentation](#dokumentation)

## Loslegen

Das Studio gehört zum Core und wird von dessen Server unter `/admin`
ausgeliefert. Einzeln installieren muss man es nicht.

1. TonkaGo installieren: [Quickstart mit Docker](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/deployment.md#quickstart-fresh-server-docker).
2. Einen Benutzer anlegen. Das Passwort kommt aus der Umgebungsvariable
   `TONKAGO_USER_PASSWORD`, nie von der Kommandozeile:

   ```bash
   tonkago user create anna anna@example.com "Anna Muster" --admin
   ```

   In Docker: `docker exec -e TONKAGO_USER_PASSWORD <container> /app/tonkago …`
   (die Variable vorher in der Shell setzen).

3. Die Übersetzungen der Oberfläche laden, nach jedem Update erneut:

   ```bash
   tonkago translations install
   ```

4. `http://localhost:8080/admin` öffnen und anmelden.

Die Oberfläche gibt es auf Deutsch, Englisch, Französisch, Italienisch und
Spanisch. Die Sprache wählt jede Person in ihrem Profil, unabhängig von den
Sprachen der Website.

## Anleitung

### Aufbau

| Bereich | Zweck |
|---|---|
| Leiste ganz links | Dokumente, Assets, Objekte, Verwaltung, Suche, Profil |
| Baum | Inhalte des gewählten Bereichs; Rechtsklick öffnet die Aktionen, Ziehen verschiebt |
| Tabs | jedes geöffnete Element hat einen Tab und eine eigene Adresse |
| Fussleiste | Speichern, Veröffentlichen und weitere Aktionen |

Unter jedem Element liegen Symbole für Eigenschaften, Versionen, Zeitplan,
Abhängigkeiten, Notizen und Tags. Welche erscheinen, hängt vom Element ab.

### Seiten bearbeiten

1. Im Baum unter **Dokumente** rechtsklicken und eine Seite anlegen. Sie liegt
   immer unter einer anderen Seite.
2. Rechts unter **Inhaltseinstellungen** die Vorlage wählen.
3. Texte direkt in der Vorschau anklicken und schreiben. Bei formatiertem Text
   erscheint die Werkzeugleiste am Feld.
4. Mit **+ Block** Bausteine einfügen, zum Beispiel Bild, Galerie, Video oder
   Raster. Blöcke lassen sich verschieben, kopieren und ausschneiden.
5. Bilder und Links aus dem Baum in die Felder ziehen oder über die Auswahl
   suchen. Bilder kann man dort auch zuschneiden.
6. **Entwurf speichern** sichert den Stand, ohne ihn zu zeigen. **Speichern &
   Veröffentlichen** stellt ihn online.

Den linken Rand der rechten Seitenleiste ziehen, um sie breiter oder schmaler zu
machen. Die Breite gilt für alle Editoren; ein Doppelklick stellt sie zurück.
Der Baum links lässt sich genauso an seinem rechten Rand ziehen. Beide Breiten
merkt sich der Browser.

Rechts finden sich ausserdem Sprache, SEO und Navigation der Seite. Das Auge in
der Symbolleiste öffnet die Vorschau in Handy-, Tablet- und Desktop-Grösse.

**Automatisch speichern** legt während der Arbeit einen privaten Entwurf an,
keine Version. Weicht er beim nächsten Öffnen von der Seite ab, fragt das
Studio, ob du ihn fortsetzen oder verwerfen willst. Abschalten lässt es sich in
den Systemeinstellungen.

### E-Mails

1. Im Baum ein Dokument vom Typ **E-Mail** anlegen und den Inhalt gestalten.
2. Rechts unter **E-Mail-Einstellungen** Betreff, Absender, Empfänger, CC, BCC
   und Antwortadresse eintragen. Ohne Absender gilt der Absender der Website.
   „An“ ist der Standardempfänger, zum Beispiel das Team.
3. **Mehr → Test senden** schickt die E-Mail an eine Testadresse, **E-Mail jetzt
   senden** in den E-Mail-Einstellungen an die eingetragenen Empfänger.

**Verwaltung → Kommunikation → E-Mail-Log** zeigt jede gesendete E-Mail mit
Parametern und Vorschau. Wie viele aufbewahrt werden, steht in den
Systemeinstellungen unter **Versionen**.

### Zusammenarbeiten

- **Bearbeitungssperre:** Wer zu bearbeiten beginnt, sperrt das Element. Andere
  sehen, wer daran arbeitet, und können die Sperre übernehmen.
- **Versionen:** Jedes Speichern und Veröffentlichen erzeugt eine Version. Alte
  Stände lassen sich ansehen und wiederherstellen.
- **Zeitplan:** Veröffentlichen oder Zurückziehen zu einem festen Zeitpunkt (UTC).
- **Notizen und Papierkorb:** Hinweise direkt am Element; Gelöschtes lässt sich
  zurückholen.

### Medien

Dateien in **Assets** ziehen, um sie hochzuladen. Der Upload läuft im
Hintergrund weiter. Der Bildeditor schneidet zu, dreht, spiegelt und speichert
das Ergebnis als neue Version; das Original bleibt erhalten.

Vorschaubilder für die Website werden unter **Verwaltung → Medien**
eingerichtet: Grösse, Zuschnitt, Format, Qualität und eigene Varianten für
kleine Bildschirme.

### Strukturierte Daten

Wiederkehrende Inhalte wie Produkte, Personen oder Termine sind Objekte. Ihre
Felder legt eine Klasse fest.

![Klasse „Produkt“ mit den Feldern Name, Preis und Beschreibung](docs/images/klassen-editor.png)

1. **Verwaltung → Struktur → Klassen**: Klasse anlegen, Felder per Rechtsklick
   hinzufügen und durch Ziehen ordnen.
2. Unter **Objekte** Einträge anlegen.
3. Die Tabelle zeigt viele Objekte zugleich: filtern, sortieren, Spalten wählen,
   als CSV exportieren und importieren.

### Verwaltung

![Verwaltungsmenü mit der geöffneten Gruppe Struktur](docs/images/verwaltung.png)

| Gruppe | Inhalt |
|---|---|
| Konfiguration | Systemeinstellungen, Website-Einstellungen, Schema exportieren und importieren |
| Struktur | Klassen, Feldsammlungen, Auswahllisten, Mengenwerte, Tags, Vordefinierte Properties |
| Lokalisierung | Sprachen und Übersetzungen (Export und Import als CSV oder XLIFF) |
| Benutzer & Rechte | Benutzerverwaltung, Rollen & Rechte |
| Medien | Thumbnail-Konfigurationen für Bilder und Videos |
| Kommunikation | E-Mail-Log, Notizen |
| SEO | robots.txt |
| Wartung | Papierkorb, Weiterleitungen, Routen, Cron-Jobs, Ereignis-Log |

Jede Person sieht nur, was ihre Rollen erlauben. Installierte Bundles ergänzen
eigene Einträge, zum Beispiel Newsletter unter „Kommunikation“.

Häufig genutzte Einträge per Rechtsklick **an die Sidebar anheften**. Die
Auswahl gilt pro Person.

### Profil und Anmeldung

Im Profil ändert man Sprache, persönliche Daten und Passwort und richtet
Passkeys oder die Zwei-Faktor-Anmeldung ein. Anmeldung über ein Firmenkonto
(OpenID Connect) schaltet der Betreiber frei, siehe
[Authentication](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/deployment.md#authentication-oidc-passkeys-second-factor).

## Tastenkürzel

Auf dem Mac gilt die Befehlstaste statt Strg.

| Kürzel | Wirkung |
|---|---|
| Strg + K | Suche über alle Inhalte |
| Strg + S | speichern in Einstellungen und Profil |
| Alt + F10 | im Textfeld zur Werkzeugleiste, Esc zurück |
| Strg + Enter | KI-Auftrag oder Notiz abschicken |
| Pos1 / Ende | in Tabellen zur ersten / letzten Spalte, mit Strg zur ersten / letzten Zelle |

## Häufige Fragen

**Statt Text stehen Kürzel wie `dashboard.title` da.**
`tonkago translations install` ausführen und die Seite neu laden.

**Ein Menüpunkt fehlt.**
Entweder fehlt das Recht (**Rollen & Rechte**) oder das Bundle ist nicht
installiert.

**Eingefügter Text verliert seine Formatierung.**
Das ist Absicht: Die Zwischenablage wird aus Sicherheitsgründen nur als Text
übernommen.

**Die Seite lässt sich nicht bearbeiten.**
Jemand anderes hat sie gesperrt. Der Hinweis oben nennt die Person und bietet an,
die Sperre zu übernehmen.

**Das Studio zeigt nach einem Update noch den alten Stand.**
Seite ohne Cache neu laden. Bei eigenen Images muss das Studio mitgebaut werden.

**Vererbung zwischen Objekten?**
Die Option im Klasseneditor ist vorbereitet, vererbende Objekte lassen sich noch
nicht anlegen.

## Entwicklung

React 18, TypeScript, Vite, Zustand und SASS. Gebaut wird mit
[Bun](https://bun.sh).

Das Studio ist ein Submodule des Cores. Code-Generierung und Übersetzungen
greifen auf Dateien des Cores zu, darum den Core klonen, nicht dieses Repo
allein:

```bash
git clone --recurse-submodules https://github.com/TonkaGo/TonkaGoCore.git
cd TonkaGoCore/studio
bun install
bun run dev          # http://localhost:5173/admin/
```

Der Dev-Server leitet `/admin/api/v1` an einen laufenden Core auf
`http://localhost:8080` weiter. Läuft dieser ohne HTTPS, braucht er
`TONKAGO_COOKIE_SECURE=false`, sonst klappt die Anmeldung nicht. Seiten von
Bundles gibt es nur über den Core, nicht über den Dev-Server.

| Befehl | Zweck |
|---|---|
| `bun run dev` | Dev-Server mit Hot Reload |
| `bun run typecheck` | Typen prüfen |
| `bun run build` | Übersetzungen, Typprüfung und Produktions-Build nach `dist/` |
| `bun run codegen` | API-Typen aus `../openapi/admin-v1.yaml` erzeugen |
| `bun scripts/extract-i18n.mjs` | alle verwendeten Übersetzungsschlüssel als CSV |

### Projektstruktur

```
src/
├── main.tsx          Einstieg, Anmeldung, Layout
├── api/              typisierte API-Aufrufe, schema.d.ts ist generiert
├── styles/           SASS, Design-Tokens, plugin-ui.scss für Bundle-Seiten
└── studio/
    ├── features/     Fachbereiche: documents, assets, objects, schema, administration …
    ├── workspace/    Tabs und ihre Adressen
    ├── tree/         Bäume für Dokumente, Assets und Objekte
    ├── ui/           wiederverwendbare Bausteine und Dialoge
    ├── sdk/          Schnittstelle für Bundles
    ├── i18n/         Übersetzungen der Oberfläche
    └── auth/         Anmeldung und Sitzung
```

### Beitragen

- Texte nie fest eintragen, sondern `t("bereich.schluessel")` verwenden und den
  Schlüssel in `translations/studio-*.csv` des Cores ergänzen.
- Vorhandene Bausteine aus `ui/` nutzen, siehe
  [Konventionen](docs/conventions.md).
- Vor dem Commit `bun run typecheck` ausführen.
- Nach einem Commit hier im Core den Submodule-Stand mit `git add studio`
  nachziehen, sonst baut er die alte Version.

### Ausliefern

Der Core liefert das gebaute Studio aus dem Ordner `TONKAGO_ADMIN_DIST_DIR`. Die
Dockerfiles von Core und Skeleton bauen es selbst.

## Erweitern mit Bundles

Bundles sind Go-Module, die das Projekt einkompiliert. Im Studio können sie:

- eigene Menüpunkte und Seiten ergänzen, auch in bestehenden Gruppen,
- Tabs, Kontextmenüs und Editor-Aktionen hinzufügen,
- native React-Ansichten über das Studio-SDK einbinden,
- Karten für das Dashboard liefern.

Seiten im Iframe übernehmen das Studio-Design über `/admin/plugin-ui.css`. Alles
Weitere steht in der [Bundle-Dokumentation](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/bundles.md).

## Dokumentation

| Dokument | Inhalt |
|---|---|
| [Architektur](docs/architecture.md) | Aufbau, Routing, Zustand, API, Editor |
| [Konventionen](docs/conventions.md) | Muster für Code, API-Aufrufe und Komponenten |
| [Styles](docs/styles.md) | SASS-Struktur und Design-Tokens |
| [Editables](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/editables.md) | bearbeitbare Felder in Vorlagen |
| [Betrieb](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/deployment.md) | Installation, Konfiguration, Updates |

## Lizenz

PolyForm Shield 1.0.0 – siehe [LICENSE](LICENSE). Der Name "TonkaGo" ist Marke, siehe [TRADEMARK.md](TRADEMARK.md).
