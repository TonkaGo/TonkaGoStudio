# Studio-Styling

SCSS-Struktur des TonkaGo-Studios. Jede Komponente hat ein eigenes
Partial — neue Komponenten bekommen eine neue Datei, keine Anhänge an
bestehende.

## Verzeichnis

1. [Struktur](#1-struktur)
2. [Import-Reihenfolge](#2-import-reihenfolge)
3. [Design-Tokens](#3-design-tokens)
4. [Neue Komponente anlegen](#4-neue-komponente-anlegen)
5. [Regeln](#5-regeln)

---

## 1. Struktur

```
src/styles/
├── main.scss                # Entry: importiert bereichsweise in fester Reihenfolge
├── _variables.scss          # Design-Tokens (--tonkago-*), Logo-Palette
├── _mixins.scss             # focus-ring, card, reset-list, tree-branch, narrow
├── _base.scss               # Reset + Element-Defaults (body, a, button, input)
└── components/              # Partials pro Komponente, nach Bereich gruppiert
    ├── _app-shell.scss      # Studio-Rahmen: Header, Icon-Rail, Sidebar, Workspace
    ├── _login.scss
    ├── _tree.scss           # Bäume, Kontextmenüs, Drag-Bänder, Lock-Marker
    ├── _tabs.scss           # Tab-Leiste
    ├── _forms.scss          # generische Tab-Inhalte: Aktionen, Formulare, Tabellen
    ├── _action-footer.scss  # gemeinsame untere Aktionsleiste
    ├── _plugin.scss         # Plugin-Workspace und Iframe
    ├── _document-editor.scss# Seiten-Editor, Vorschau, Link-Editor
    ├── documents/
    │   └── _document-versions.scss # Versions-Timeline + Preview-Stage
    ├── _asset-editor.scss   # Asset-Tab, E-Mail-Body
    ├── _class-editor.scss   # Klassen-Editor + Layout-Designer
    ├── _admin-area.scss     # Sprach-Chips, Admin-Navigation
    ├── _grids.scss          # Asset-/Objekt-Grids + Grid 2.0 (Auswahl, Spalten)
    ├── _modals.scss         # Dialoge, Create/Site-Modals
    ├── _layout-editor.scss  # Brick-Layout-Editor im Iframe
    ├── _element-extras.scss # Extras-Hülle: Tags/Notizen/Abhängigkeiten/Zeitplan
    ├── elements/
    │   ├── _element-properties.scss # Property-Zeilen + Picker/Custom-Footer
    │   └── _properties-table.scss   # gemeinsame Inline-Tabelle (alle Flächen)
    ├── administration/      # reserviert für eigene Verwaltungs-Partials
    ├── _notifications.scss  # Bell + Inbox
    ├── _search.scss         # Such-Modal + Element-Selector
    ├── _workflow.scss       # Workflow-Status-Karten
    ├── _edit-lock.scss      # Edit-Lock-Banner
    ├── _icons.scss          # Material-Symbols @font-face + .material-symbol
    ├── _translations.scss   # Export/Import-Formulare
    └── _wysiwyg.scss        # Rich-Text-Editor (Iframe)
```

## 2. Import-Reihenfolge

Das Mixin `tree-branch` vereinheitlicht Einrückung und Verbindungslinien
der Klassenstruktur sowie der Seiten-, Asset- und Objektbäume.
In den Navigationsbäumen liegt die Verbindungslinie mittig unter der
Ausklappspalte; die erste Eintragsebene hat keine Verbindungslinie und
keinen zusätzlichen Einzug.
Die immer sichtbare Abschnittsüberschrift und der virtuelle Wurzelknoten
stehen ohne Ausklappspalte am linken Rand.

`main.scss` importiert die Partials bereichsweise (Shell, Plugins,
Administration, Editoren, Elemente) in **fester Reihenfolge** —
CSS-Kaskade und Spezifität bleiben dadurch stabil. Neue Partials
werden im passenden Bereich eingefügt, nicht angehängt. Jedes
Partial beginnt mit den beiden `@use`-Zeilen auf die Tokens; der
Pfad folgt der OrdnerTiefe:

```scss
@use "../variables" as *;         // components/_<name>.scss
@use "../../variables" as *;      // components/<bereich>/_<name>.scss
@use "../mixins" as *;
```

## 3. Design-Tokens

Alle Farben, Radien, Abstände und Fonts laufen über `--tonkago-*`-Custom
Properties in `_variables.scss` (Palette aus dem Logo: Espresso
`#33241a`, Karamell `#b86828`, Amber `#e09040` auf warmem Creme).
**Keine hartcodierten Farben in Komponenten-Styles** — neue Farben
gehören als Token in `_variables.scss`.

Bedienicons verwenden die lokal gebündelte Material-Symbols-Schrift,
in React über `Icon`, in der Dokumentvorschau über die dort injizierten
Iframe-Styles. Die Symbole erben die Farbe des Bedienelements; Icon-Buttons
erhalten eine zugängliche Beschriftung.
Studio-Dialoge verwenden die gemeinsamen Header-, Body- und Footer-Styles
in `_modals.scss`; nur fachliche Inhalte und Größen werden separat gestaltet.

## 4. Neue Komponente anlegen

1. Partial im passenden Bereich anlegen
   (`components/<bereich>/_<name>.scss` für Fachflächen wie
   Dokumente/Elemente/Administration, sonst direkt unter
   `components/`), oben die beiden `@use`-Zeilen mit korrekter Tiefe.
2. In `main.scss` im selben Bereich `@use "components/<bereich>/<name>";`
   einfügen (Kaskaden-Reihenfolge beachten).
3. Selektoren auf die Komponente begrenzen; globale Element-Styles
   gehören in `_base.scss`. Gemeinsame Bausteine (z. B.
   `PropertiesTable`) bekommen ein eigenes Partial im
   Fachbereichs-Ordner — nie Styles in fremde Partials hängen.

## 5. Regeln

- **Keine Anhänge** an fremde Partials: Styles einer neuen Komponente
  bekommen eine eigene Datei.
- `!important` nur für gezielte State-Overrides (z. B.
  `.grid-row-selected`), sonst vermeiden.
-IFrame-Styles (`.tonkago-*` im Layout-Editor) gehören in die Partial
  der Komponente, die sie injiziert — sie werden mit dem Studio-Bundle
  ausgeliefert und wirken im same-origin Preview-Iframe.
- Der Editable-Arbeitsstand injiziert die Inline-Textfeldregeln zusammen
  mit den übrigen Iframe-Editorregeln; sie übernehmen Schrift und Farbe
  aus dem Kundentemplate. Der Inline-WYSIWYG-Modus verändert das Styling des
  eigentlichen Textes nicht und zeigt seine Werkzeugleiste außerhalb des
  Layoutflusses. Diese Regeln wirken nicht im öffentlichen Layout.
