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
- **`StudioLayout.tsx`:** Header (Brand, Bereichs-Umschalter
  Inhalte/Verwaltung, Search-Button, User, NotificationBell, Abmelden),
  linke Sidebar (Inhalte: Dokument-/Asset-/Objekt-Baum; Verwaltung:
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
- **Pro Domain ein Wrapper-Modul** in `src/api/`: `documents.ts`,
  `assets.ts`, `roles.ts`, `fieldcollections.ts`, `search.ts`, … Jedes
  exportiert typisierte Funktionen; Roh-Responses mit Status-Zugriff
  gehen durch `apiRaw` (z. B. Data-Loss-Handling beim Klassen-Save).
- **OpenAPI:** `bun run codegen` generiert `src/api/schema.d.ts` aus
  `../openapi/admin-v1.yaml` (die späteren Endpoint-Runden liegen noch
  nicht im YAML — die Wrapper für sie sind handgeschrieben).
- Mutierende Aufrufe übergeben den CSRF-Token **immer** explizit
  (drittes Argument).

## 5. Events (SSE)

`useStudioEvents.ts` öffnet `EventSource /admin/api/v1/events`
(Session-Cookie authentifiziert) und übersetzt Server-Events
(`document.published`, `job.done`, …) in das window-Event
`tonkago:tree-changed`, auf das Bäume und Grids mit Reload reagieren.

## 6. Editier-Flows

- **Dokumente (`tabs/DocumentTab.tsx`):** Abschnitts-Navigation (Edit/
  Preview/Eigenschaften/Versionen/Extras/Workflow), Einstellungs-Sidebar,
  **Iframe-Layout-Editor** (`IframeLayoutEditor.tsx`): rendert
  `/documents/{id}/preview` same-origin und injiziert pro Area eine
  Brick-Toolbar, pro Brick Feld-Widgets (inkl. WYSIWYG via `wysiwyg.ts`)
  und pro Editable-Marker Inline-Controls; Struktur-Änderungen mutieren
  den Iframe-DOM direkt. Draft/AutoSave (Debounce → `POST /save`),
  Publish/Unpublish, Versions-Panel (Restore), Convert-Control,
  Translations-Panel.
- **Objekte (`tabs/ObjectTab.tsx`):** Formular aus der
  Klassendefinition (inkl. lokalisierte Felder mit Sprach-Chips,
  Field-Collection-Editor), Optimistic Locking (`base_version`),
  Publish/Unpublish, Version-Historie + Restore, Workflow-Status,
  ElementExtras.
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

- Brick-Toolbar (Reihenfolge, Ausschneiden/Kopieren, Entfernen) und
  Brick-Feld-Widgets (Manifest-getrieben, `data-tonkago-*`-Marker).
- WYSIWYG-Editables erhalten eine Quill-artige Toolbar
  (`studio/wysiwyg.ts`) mit `document.execCommand`; der HTML-Output
  wird beim Speichern **serverseitig** durch den Allowlist-Sanitizer
  (`internal/core/htmlsan`) gereinigt.
- AutoSave: debounced Draft-Save; der Server dedupliziert per
  Content-Hash. Save liest die Werte zum Save-Zeitpunkt aus dem
  Iframe-DOM (ReferenceCMS-Prinzip: Zustand im Iframe, Dirty-Flags im Studio).

## 8. Styling

SCSS mit Partials pro Komponente — siehe [docs/styles.md](styles.md).
Design-Tokens (`--tonkago-*`) leben in `_variables.scss` und sind an die
Logo-Palette angepasst (Espresso/Karamell/Amber).
