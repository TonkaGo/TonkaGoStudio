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
    ├── StudioLayout.tsx        # Header, Icon-Rail, Sidebar, Workspace, globales Search-Modal
    ├── auth/authStore.ts       # Session-State + CSRF-Token, Login/Logout
    ├── workspace/              # Mehrfenster-System: tabsStore (Zustand) + tabRoutes (URL-Sync) + WorkspaceTabs (Rendern)
    ├── tree/                   # Dokument-/Asset-/Objekt-Bäume (lazy, Drag&Drop, Kontextmenüs)
    ├── tabs/                   # Editor-Tabs: Document, Asset, Object, Class (+ Layout-Designer), Grids, Verwaltungs-Tabs
    ├── ui/                     # SearchModal, ElementSelector, NotificationBell, Icons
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
