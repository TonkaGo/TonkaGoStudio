# Studio conventions

Mandatory model for the TonkaGo-Studio. Completes the work rules `AGENTS.md` (§ Labour Rules) — Rule 11 (Documentary care for `AGENTS.md` **and** `docs/git.md`) also applies here, in addition, this file is maintained with new conventions.

## Table of contents

1. [Language and formatting](#1-language-and-formatting)
2. [API calls](#2-api-calls)
3. [State](#3-state)
4. [Components](#4-components)
5. [Type checking and builds](#5-type-checking-and-builds)
6. [Dependencies](#6-dependencies)

## 1. Language and formatting

- Code/Identifier/Commits English; UI texts only about `t("schluessel")`, catalogs in `translations/studio-*.csv` of the core.
- React functional components with hooks, not class component code.
- Technical tabs and their auxiliary building blocks are shared under `src/studio/features/<fachbereich>/`. Workspace views are in `workspace/`, interdisciplinary logic in `shared/`, and reusable UI building blocks in `ui/`. Common building blocks are shared, not copied.
- Direct DOM injection into the preview iframe only via `IframeLayoutEditor.tsx` (+ `wysiwyg.ts`); server-side rendered markers (`data-tonkago-*`) are the contract.

## 2. API calls

- **Always over `api/client.ts`** (`apiFetch`/`apiJson`/`apiRaw`) — never raw `fetch` with base URL strings. `keepalive`Use requests for tab closing (edit-lock release) `fetch(apiUrl(...))`.
- Mutating calls explicitly pass the CSRF token (from `authStore`).
- One wrapper module per domain in `src/api/`; new endpoints get typed functions, no inline URLs in components.
- Error: `messageOf(err)` from `shared/messages.ts` renders API messages; raw `alert` only for confirmations (`window.confirm`).

## 3. State

- **State** for UI state (auth, tabs, sidebar search) — no redux, no server state cache: Tab data is loaded per tab and freshly pulled via SSE events (`tonkago:tree-changed`).
- Tab-State (Editables, Forms) lives **in the tab**, not globally; `dirty` over `tabsStore.setDirty` — Blocks closing.
- AutoSave writes Debounced Drafts to the server; the server deduplicates (content hash).

## 4. Components

- Keep props small; cross-tab navigation over `useOpenTab()` (`workspace/tabRoutes.ts`) — Tabs are keyed `${kind}:${ref}`.
- Implement common action bars with `ActionFooter`; open dialogs via `uiAlert`, `uiConfirm` and `uiPrompt` instead of new native dialogs.
- Own Studio dialogs use `ui/Modal` with title, `onClose`, content and optional `footer`; actions and status check remain with the caller. Set `data-modal-autofocus` for initial input focus; use `closeDisabled` for ongoing non-cancellable actions. Dialogs with input set `dismissOnBackdrop={false}`, so a click beside them does not discard it; Escape and the buttons still close them.
- Edit-Lock: `useEditLock(kind, id)` in the mount tab; Acquire on the first edit, release on the unmount (keepalive), foreign holder → `EditLockBanner` with takeover.
- Direct DOM manipulation only in the iframe editor; otherwise React-State.
- Always use the global `ReferenceInput` (`ui/ReferenceInput.tsx`) — an editor-typical drop field (tree drag & drop with `text/tonkago-{document,asset,object}`, picker, path chips, ID storage) for object fields, properties, link destinations and brick settings. build no second reference component next to it; control constraints over `field`/`allowedKinds`/`fixedKind`/`multiple`.
- Always ordered reference lists via the common `TokenListField` (`ui/TokenListField.tsx`, drag&drop sorting and arrows, delete button at the back, “+ Add” at the bottom; cap over `maxItems`) — used by the `assetlist` Brick setting, the element/folder pickers in brick modal, and multi-valued `ReferenceInput` fields (single references with cap 1).
- Always use the global `LanguagePicker` (`ui/LanguagePicker.tsx`) — profile language, document settings, translation input, voice attachment and fallback chains in the system settings. No second language selects (raw codes/free text) are built next to it; flags exclusively via `FlagIcon` (`ui/FlagIcon.tsx`, language→country allocation there, full names via Intl).
- Always render properties via the common `PropertiesTable` (`features/elements/`) — element tab and management share grid, inline editors (`PropertyValueEditor`) and SCSS (`components/elements/_properties-table.scss`); no second table implementation next to build it.
- Cut images before the upload with `ui/ImageCropDialog`: give it the file and the pixel size of the result, `onApply` receives a small PNG. It moves, resizes and rotates by mouse, touch and keyboard. The geometry is in `ui/cropGeometry`, shared with the asset image editor. The server must still check the upload. Show users with `ui/UserAvatar` (picture or initial).
- Success messages via `useToastStore` (`ui/toastStore.ts`, global `ToastStack` in layout) instead of inline banner; errors remain visible inline. In the document editor, the stack docked in the lower corner of the iframe area (`data-studio-toast-host`) above the footer.
- Accessibility: `role`/`aria-label` for interactive devices, focus ring over `_base.scss`.

## 5. Type checking and builds

- `bun run typecheck` (tsc --noEmit) must be green — **None** `any`- Escapes without comment; API forms from `src/api/types.ts` or the wrapper modules.
- OpenAPI types via `bun run codegen` (`src/api/schema.d.ts`); newer endpoints are still hand-typed — follow in the YAML update.
- DoD: `bun run typecheck && bun run build` green, then committen (submodules first — see `docs/git.md` §5).

## 6. Dependencies

- New npm packages are only MIT/Apache 2.0 compatible and after consultation (AGENTS working rule 5); prefers stdlib-like solutions (e.g. own WYSIWYG instead of editor framework).
- `bun.lock` is committed; builds use `--frozen-lockfile` (Docker stage).

## Reference and storage indicators

Use the shared `LinkedCell` in the asset and object grids. Only administrators
receive a cross-site result. Keep unknown values and asset folders as a dash.
The first ascending sort puts rows without a detected direct link first across
pages. Saved profiles may need to enable **Linked** in the column picker.
Dynamic lookups by path, folder or controller can still use these rows.

**System settings → Storage → Measure storage** requests aggregate bytes from
`GET /settings/storage` on demand. Only administrators see this report. The
last two values are subsets of the other categories. The hourly cleanup switch
uses the settings catalog. Only temporary files expire through this job.
Review previews separately, including any pending restore, before manual cleanup.

## Shared helpers

- Downloads: `downloadFrom` loads an export of the admin API, `downloadBlob` offers a finished file (`shared/download.ts`). Never build the link in a component.
- Fields of classes and field collections: `features/schema/classFields.ts` converts between definition and form (`toEditable`, `toDefinition`) and holds the shared edits (`fieldEdits`).
- Tree rows open their menu for touch and keyboard with `tree/TreeRowMore`.
- Element pickers of the preview use `useElementSelection` and `ElementSelectionDialog` (`features/documents/elementSelection.tsx`).
- A new field type in the preview gets its own `features/documents/editable<Type>.ts`. It receives an `EditableContext` and what it needs from the editor as `host`.

## Grid profiles

Use `DataGrid` and `useColumnProfile` for tabular overviews. Mark identifying
columns as required. Give React headers a plain-text label for the chooser.
Keep specialized editing controls, permission matrices and version diffs
separate where their keyboard interaction differs from a listing.

`FolderOverview` supplies tiles and a single-click list for documents.
`AssetGridTab` does the same for assets with server pages. Both use
`FolderTiles` and `useGridView`. Both views render inside `ElementGrid`; do not add a second header
or toolbar for a view. `folderGridKey` scopes preferences to an element kind and stable
folder ID. Object grids include the class ID and fall back to the global
class layout until a local override exists. Reset removes the override.
The tile/list choice uses the same profile API under a separate `.view` key.
Widths stay in browser storage scoped to the user. Translation language
checkboxes and the chooser update the same layout. Studio and content
translations have separate preferences.

Run `tests/folder-grid-browser.html` via the Studio Vite server under
`/admin/tests/` to check single-click navigation, folder switching and
toolbar alignment with a simulated profile API.

## Column widths

`DataGrid` stretches untouched columns over the full width. After the first
resize every column keeps its exact width (`is-sized`) and an empty last
column takes the spare room. A drag changes only the `col` element; the rows
render once at the end.

## Live lists

Every list of elements calls `useGridRefresh(reload, paused)`. It reloads
after a change in this tab, another tab or by another user, waits while a
cell is edited, and waits while `paused` is set (rows are selected).
An embedded object list fills its panel; all other panels keep their padding.

## Lists that load while scrolling

Put `ui/LoadMore` below a list that the server returns in parts (event, email and
error log). It loads the next part shortly before the end comes into view. Pass
the key of the last entry as `cursor`. After an error it waits for a click or for
the user to scroll back.

## Grid filters and bulk edits

`GridFilterControl` provides the filter button, the dialog and the saved
filters. The grid passes its criteria as `value` and renders the fields.
Read saved filters only through `parseObjectFilter`, `parseAssetFilter` or `parseDocumentFilter`
in `shared/gridFilters.ts`, since stored content can be outdated. The kinds
and operators there mirror `internal/service/grid_conditions.go` in Core.
`BulkEditDialog` sends one change in small requests to `/objects/bulk` or
`/assets/bulk` and lists failed elements. Do not loop over single saves.

## Time-limited links

`ShareLinksDialog` handles the links of one page or file. The answer to creating
a link is the only one with the address. Keep it in the state of the dialog and
never store or log it. Core decides about rights, duration and passwords.

## Choosing an object of a class

`ui/ObjectSelect` lists all objects of some classes with title and path. It shows
the given fallback, usually the element picker, when the list fails to load or has
more than 500 entries. Brick settings use it with `"display": "select"`.

## Dialogs and menus

Use `uiAlert`, `uiPrompt` and `uiConfirm` from `ui/dialogs` for queued dialogs. For deletion, call `await uiConfirmDelete(message, optionalTitle)` and return early on cancellation. Keep the localized, element-specific warning, permissions and mutation in the caller. The shared host provides a translated action, warning icon, destructive button and initial focus on Cancel. Custom dialogs use `Modal` and can mark the preferred focus target with `data-modal-autofocus`.

`useMenuNavigation` handles the tree and grid context menus, profile menu, element copy menu and standard footer menu. Attach the ref to a menu or its wrapper with a trigger button. Use enabled buttons with `role="menuitem"`. Place a nested menu after its trigger with `aria-haspopup="menu"` and `aria-expanded`. The hook skips headings, separators and disabled actions. It handles outside clicks, arrow keys, Home, End, Escape and Tab. Keep permission checks in the code that supplies menu actions.

Use `ui/SplitButton` for a main action with a few related ones, such as **Save & Publish** with **Unpublish** in the page and object editors. The arrow opens the menu upwards. Pass only the entries that apply now; without entries it is a normal button. It shares the entries and the keyboard control with `FooterMoreMenu`.

The document editor retains its portal-based cascade because its panels live outside the trigger wrapper. The shared hook expects a single DOM subtree. Open `tests/dialogs-menus-browser.html` via Vite to exercise focus, cancellation, prompt submission and nested menus without changing content.

## Drag and drop feedback

`ui/dragDrop` shares row geometry, feedback cleanup and edge speed. `StudioLayout` installs the scroll listener once. The preview iframe keeps its own event handling and uses the same speed curve. Compute insertion from the visible row at both dragover and drop. Use `reorderIndex` for local arrays because removing the source shifts later slots.

`tree/treeDrop` handles local moves in the document, asset and object trees. Only the deepest row handles a drop. The source must match the ID of a connected branch dragged in this Studio window. A branch cannot move into itself or a visible descendant. Documents support before, after and inside positions, except links which only allow sibling placement. Asset files support ordering within their sibling list. Folders accept moves. File uploads use their own handling.

The indicator communicates the element kind and position. The target still validates IDs, specific types, limits and permissions. Backend access checks remain authoritative. Reference drops copy a link. They never move the original element.

Run `tests/drag-feedback-browser.html` and `tests/brick-drop-browser.html` through Vite to check positioning, scrolling, incompatible targets, cleanup, nested branches and local moves with synthetic events.
