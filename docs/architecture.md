# Studio architecture

SPA architecture of the TonkaGo-Studios. Binding basic rules are in place `AGENTS.md` (work rules); this document describes the implementation in the studio repo and is taken care of in every architectural change.

## Table of contents

1. [Application shell and rendering](#1-application-shell-and-rendering)
2. [Routing and URL synchronization](#2-routing-and-url-synchronization)
3. [State management with Zustand](#3-state-management-with-zustand)
4. [API layer](#4-api-layer)
5. [Events (SSE)](#5-events-sse)
6. [Editing workflows](#6-editing-workflows)
7. [Document editor (iframe)](#7-document-editor-iframe)
8. [Styling](#8-styling)

## 1. Application shell and rendering

- **Entry:** `src/main.tsx` → `App.tsx` with `BrowserRouter` (`basename="/admin"`): `/login` → `LoginView`, `/*` → `AuthGuard` + `StudioLayout`, global `ModalHost`.
- **`StudioLayout.tsx`:** left icon bar with logo, profile menu (own profile data, password change and log-out), notifications, search and area switches; left sidebar (contents: document/asset/object tree; administration: modular menu), right the `WorkspaceTabs` area, plus `UploadProgressModal` and `SearchModal`.
- **Dialogues:** `studio/ui/Modal.tsx` provides the common frame with header, scrollable content and optional footer. Portals allow nested dialogs; Escape and Tab are only applicable to the top dialog, focus returns when closed. `ModalHost` continues to manage the queue for Alert, Confirm and Prompt. Iframe plugins manage their own dialogs.
- **AutoSave:** `documents.autosave_enabled` controls the document AutoSave for pages and snippets; by default, it is active. If the settings query fails, it does not automatically save and displays an error. AutoSave periodically writes to the private draft (`PUT /documents/{id}/draft` → `version_drafts`, one draft per document and user, without version and without save hooks). Explicit saving, publishing and recovering discard your own, non-newer draft conditionally based on the version time; a parallel newer draft remains preserved. Document detail and editmode preview overlay your own draft (name-based, types of work chain remain); a different draft is offered when opened in the dialog to continue or discard. The rollout is pending along with migration 0046.
- **Areas:** `area`-State (`content` | `admin`) — initial area from `user.perspective`, URL sync switches automatically.
- **`SectionSubnav`** (`studio/ui/SectionSubnav.tsx`) is the common horizontal tab bar for editor sections, used in document, asset and object editors and responsive thumbnail media queries, including keyboard navigation and accessible tab panel references. `sdk.SectionSubnav` With plugin-side state over `sdk.useState` use them. `WorkspaceTabs` remains separate and manages open items.
- ** Folder:** `studio/features/` bundles editors and their auxiliary modules according to department. `studio/shared/` contains interdisciplinary logic, `studio/ui/` reusable UI modules and `studio/workspace/` tab management and independent workspace views.
- **Object inheritance (working status):** `ClassTab` offers the opt-in `allow_inheritance`. Tree and object editor contain an integration for inheriting children that has not yet been released: effective values, origin and explicit field and language overwrites. The write path transmits only its own values; during storage and reloading, standard field inputs are blocked so that later inputs are not overwritten. The generated API types also contain the experimental object PATCH: When inheritance is activated, it changes its own overrides, where `null` explicitly emptys a value. Inheritable objects are not tractable in the tree. Their context menu sorting writes the complete sibling order under the same parent object and cannot change the inheritance parent reference. The object grid shows effective stored work values; search and
  Sorting takes place before pagination on these values. Without reading right to an ancestor, the inheriting object is not listed. Multiple selections use structured lists in the editor and in the payload instead of comma-separated strings; localized field collections and multiple selections are also transmitted in a structured manner for each language during regular storage. Date with time and time use their respective native input types. Field changes to classes with inheriting objects are rejected on the server side until complete data migration. Erasing protection, schema changes and full browser checking remain open before release. Automatic and display: Creating an object under an object parent node of the same class automatically inherits when the class sets `allow_inheritance` (Regular-Create-Path, Overrides only);
  Investment dialog shows a hint if the selected class is parent class. In the editor, inherited values are grayed out italic (`.field-inherited`), own values receive an X in the field line (`.inheritance-restore`), which restores inheritance; the object tree marks hereditary children with `subdirectory_arrow_left` (`.tree-inherited-icon`)The isolated browser run is under `tests/object-inheritance-ui-browser.html`.
- **Extensions:** Compiled bundles provide navigation records and own workspace tabs as native studio modules or with sandboxed iframe. `/admin/plugin-view/<bundle>/<unterseite>` is separate from the actual plugin route, so reloading loads the SPA instead of the iframe content. Native modules define their saucers themselves via the studio SDK; with `replacesPlugin` a registered native menu entry can hide the iframe entries of the bundle; without this entry, the iframe navigation is retained as a relapse. `sidebar`Entry opens the plugin directly via a button in the left icon bar; native replacements suppress duplicate iframe buttons. iframe plugins manage their own interface. ReactTabs within existing editors are not yet a defined
  Extension point.
- **Inline Text-Editables:** `inlineEditable.ts` replaces the content of the built-in input and textarea markers with native text fields and reports inputs via the existing Editable Callback. Custom-Editable-Widgets remain unchanged. In edit mode, the core textarea content renders with an inline element so that nested paragraphs are not separated from the marker by the HTML parser; the live output remains unchanged. WYSIWYG renders its edit marker directly on the public root element and uses the explicit inline mode of `wysiwyg.ts`: the toolbar is outside the content and changes are reported via the same callback. The normal WYSIWYG deployment sites keep their previous editor. Area-Bricks use the same marker and callback paths: Link-Bricks open the common link modal and store the full link data object;
  Richtext bricks can be edited directly as WYSIWYG. The optional WYSIWYG toolbar configuration comes from the edit mode marker for pages and from the field manifest for bricks; the common inline editor thus filters its controls. Invalid configuration is reported in the iframe; the server-side sanitizer remains independent. Image editors take over alt text and titles from the asset metadata if no editable alt text is set. Page images and image bricks run through the same image edit handler: asset search, blank, marker/hotspots, asset tab, tree position, upload and empty. Uploads use the folder explicitly configured in the edit mode, or the automatically created asset root folder `uploads`.
  Path and highlights the goal in the “In-Tree” command. Inline mode, only plain text from the clipboard is inserted and content drop is prevented; the server-side HTML allowlist still applies. Other editable types are still open.
- **Document Writes:** Per open document, `autosaveQueue.ts` serializes AutoSave, save, publish and restore. Newer pending AutoSave values replace older ones, and revision counters prevent an older response from marking newer entries as stored. Open document tabs remain mounted when changing tabs; a browser warning protects when leaving with unsaved changes. The queue does not coordinate disconnected browsers and cannot take back a server request that has already begun when closed. Editor and preview both load the work state, with live fallback only if no draft exists. A database marker distinguishes empty drafts from missing ones. New document version snapshots store its type for each editable; older snapshots without types are not restored.
  Further studio widgets are partially prepared, but the corresponding template methods and complete core writing paths are missing in this core state. The available interface documents the core in `docs/editables.md`. Table deletions use the common confirmation dialog. The image selection checks the asset type before transfer and keeps the dialog open if there is an error.
- **`ActionFooter`** unifies the action bars of documents, assets, objects, classes and field collections. Always reload on the left, the “More” menu and the path, on the right save draft and publish.
- **`SettingsSidebar`** is the right sidebar of all editors. Section icons are at the top in the order of the host; the arrow at the bottom only opens and closes the panel. `SidebarResizer` (drawing, arrow keys, double click = default); it applies to all bars and is located per browser in `localStorage` (`ui/sidebarWidth.ts`, CSS variable `--studio-sidebar-width`The element tree (`.studio-tree`) Use the same handle with `treeWidth` and `--studio-tree-width`.
- **`ModalHost`** keeps the keyboard focus in the dialog and returns it after completing the dialog queue.

### Loading workspace tabs

`WorkspaceTabs.tsx` declares feature tabs with `React.lazy` at module
scope. The dashboard, navigation, tab strip and bundle hosts remain
available during loading. Keep shared utilities such as `assetDisplay.ts`
and `profileInitial.ts` independent of editor components. Importing a
helper from a tab in the shell can pull the whole tab into the entry file.

The active feature view has its own Suspense fallback and error boundary.
Each document uses a separate keyed `DocumentPane`. A restored inactive
pane initially renders nothing. After its first activation the editor
remains mounted and uses the existing hidden container when inactive.
This preserves drafts and keeps editor loading independent of other tabs.
Bundle registration and permission checks continue through the existing SDK
and Core APIs.

To verify a production build, restore two documents with the dashboard
selected. In the network panel, confirm that no document editor module or
document edit lock is requested before activation. Open both documents in
turn and check that the editor module downloads once. Switch back to the
first tab and verify that its editing state survives. Deploy the complete
`dist` directory together, including the hashed JavaScript files.

## 2. Routing and URL synchronization

Studio uses React Router 7 in browser mode under `/admin`. When updating the router, verify that opening a protected tab while signed out returns to the requested URL after login. Check reload and browser history on narrow and wide screens.

- Each tab has its own URL (`workspace/tabRoutes.ts`): `/admin/documents/17`, `/admin/objects-grid`, `/admin/roles` ... `tabFromPath()` parsed the URL back to a tab destination, a reload restores the open tabs.
- **`tabsStore`** (`workspace/tabsStore.ts`): Tabs are keyed `${kind}:${ref}`; `dirty` flag blocks closing (close guard in `WorkspaceTabs`), `forceClose` for explicit discard, right-click menu for bulk close.

## 3. State management with Zustand

| Store | File | Purpose |
|---|---|---|
| `authStore` | `studio/auth/authStore.ts` | `user`, `csrfToken`, `ready`; Login/Logout/Refresh; 401 → global `tonkago:unauthorized` event |
| `tabsStore` | `workspace/tabsStore.ts` | Open tabs, active tabs, dirty flags, close guards |
| `sidebarSearch` | `tree/sidebarSearch.ts` | Search field of the sidebar |

Server-State deliberately **doesn’t** get into a global cache: data is loaded per tab and invalidated/updated via SSE events (`useStudioEvents` → `tonkago:tree-changed`).

## 4. API layer

- The thumbnail editor sends general output options, group and description as well as media query variants with optional own transformation lists to the thumbnail API. Without own list, the default list is adopted; an empty list gets the original size at 1× in pipeline mode. Previous size/mode configurations are converted into transformations for the editor when loaded and variant overrides of global options including quality are removed in the database. These changes are only adopted when stored. Responsive sources are output for image editing and image bricks in the `<picture>` element. Both use the same server-side renderer and asset metadata for alt text/title; a set editable alt text takes precedence over the asset alt text.
- Add **Watermark** as the final thumbnail transformation. Choose text with optional shadow or pick an image asset (PNG, JPEG or WebP up to 8 MiB and 4096 × 4096). Choose a corner or centre, set the inset, opacity and font size or maximum logo width. An independent media variant has its own list. Removing the step disables it.
- **`api/client.ts`** is the control center: `apiFetch`/`apiJson` with `credentials: "include"`, `X-CSRF-Token` header (from `authStore`), `ApiError` (status/code/message/fields) and 401 → `tonkago:unauthorized`.
- **Home Pages:** The page tree edits a separate site with main domain and additional domains for each home page; error pages can be assigned via the document tree or document selection. Internal link documents remain relative within a site and use their main domain for other sites, if available. The default home page is selectable. Without selection, the first home page in the document tree applies.
- **Per domain one wrapper module** in `src/api/`: `documents.ts`, `assets.ts`, `roles.ts`, `fieldcollections.ts`, `search.ts`, ... Each exported typed function; raw responses with status access go through `apiRaw` (e.g. data loss handling at the class save).
- **OpenAPI:** `bun run codegen` generates `src/api/schema.d.ts` from `../openapi/admin-v1.yaml` (the later endpoint rounds are not yet in the YAML — the wrappers for them are handwritten).
- Mutant calls pass the CSRF token **always** explicitly (third argument).
- **Own profile:** `PUT /auth/me` only processes its own profile data. `POST /auth/me/password` checks the current password and rotates the current session including CSRF token; other sessions are not revoked. Errors when logging out are displayed instead of simulating a successful logout.

## 5. Events (SSE)

`useStudioEvents.ts` opens `EventSource /admin/api/v1/events` (session cookie authenticated) and translates server events (`document.published`, `job.done`, ...) into the window event `tonkago:tree-changed`, to which trees and grids react with reload.

## 6. Editing workflows

- **Translations (`features/translations/TranslationsTab.tsx`):** Texts are grouped by key per area and displayed in an editable table column per language. `messages`, `studio` and existing or new bundle areas are selectable. Import and export refer to the selected area; confirmed deletion affects all languages of the key within this area. Object layouts read their captions from `studio`.
- **Documents (`features/documents/DocumentTab.tsx`):** Section navigation (Edit/Preview/Properties/Versions/Extras/Workflow), Settings Sidebar, Foldable Sidebar with left toolbar, an active section and a block palette for click and drag-and-drop as well as edge-aligned action bar, **Iframe layout editor** (`IframeLayoutEditor.tsx`): renders `/documents/{id}/preview` same-origin and injects one Brick Toolbar per area, per Brick field widgets (incl. WYSIWYG via `wysiwyg.ts`) and per Editable Marker inline controls; structure changes mutate the Iframe DOM directly. Draft/AutoSave (Debounce → `PUT /draft`), Publish/Unpublish, Versions Panel (Restore), Translations Panel.
- **Workspace:** Cross-area tab bar and independently scrolling content; documents, assets, objects, classes and field collections have a lower action bar.
- **Email templates:**Email documents can use a separate `site/emails/*.html` template with editables and a separate draft. Relative links and image sources are currently rejected for sending. An email document should be usable for contact forms and newsletters without subdivision by purpose; “Newsletter” means only an example template. Contact forms and their MVC controllers are provided in the skeleton; processing is not configured in the studio. Form connection, personalization and newsletter queue are open.
- **Objects (`features/objects/ObjectTab.tsx`):** Form from the class definition (including localized fields with voice chips, field collection editor). `workingData()` gives the state to edit: inherited values or the newest saved version, never the published `object.data`. The common section navigation separates editing, versions, ElementExtras and workflow; the tabs of the class layout remain within the editing. Optimistic Locking (`base_version`), Publish/Unpublish and Restore.
- **Classes and field collections:** The common layout editor provides multiple selections of existing object classes for object relation fields. Saved names and unknown classes remain visible; blank selection allows all classes. Stock values are checked during object storage, not even when changing the class definition. Multiple asset and multiple relationship fields use the reference editor; only real field collections use the field collection editor.
- **Mixed relations (in development):** `ReferenceInput` stores typed references and accepts previous object IDs. Selection and drag-and-drop check targets and type filters; checking stock values for definition changes and full CMS integration are open. Asset fields use the same input module but still store asset IDs; their allowed asset types are configured separately. Invalid field collections are displayed and rejected when stored instead of quietly replacing their content with an empty collection. Element types in the field inspector group their foldable subtypes; when the last element type is unselected, “all allowed” applies again.
- **Versions (`features/versions/`):** `VersionHistoryPanel` is shared by documents, assets and objects. "Compare with" shows two versions: `versionDiff.ts` turns the contents into rows and marks changed words (targets of links and images are part of the text), `VersionCompareTable` renders them. Documents also show both previews side by side.
- **Translation status (`features/translations/TranslationStatusTab.tsx`):** open translations of all pages from `GET /translation-status`. The language section of a page shows the same states and confirms a translation.
- **Assets (`features/assets/AssetTab.tsx`):** Preview, metadata (old/focus), edit image (Crop/Resize/Focus → new version), versions, workflow, ElementExtras.
- **ElementExtras (`ElementExtras.tsx`):** common panel for all three element types: properties (with inheritance), tags, notes, dependencies (Requires/Required-by with jump to the element), schedule (document/object).

## 7. Document editor (iframe)

The iframe loads the real server-side preview; the studio injects editing controls directly into the DOM:

- Brick toolbar (insert afterwards, order, cut/copy, remove) and Brick field widgets (manifesto-driven, `data-tonkago-*` markers).
- A manifest-controlled setting modal provides select, asset folder, thumbnail and mixed element selection. The selector filters tree and search by element type, subtype and object class; navigation folders remain visible. The core checks targets and rights again when it is saved, published and restored. The preview is updated after it has been saved.
- WYSIWYG-Editables receive a quill-like toolbar (`studio/wysiwyg.ts`) near the active text field, above or below depending on the space in the preview iframe and limited to its width. It adapts to the field width and follows scrolling and size changes. The toolbar uses `document.execCommand`; the HTML output is cleaned on the **server side** by the allowlist sanitizer (`internal/core/htmlsan`).
- Newly pasted and copied bricks receive their HTML asynchronously via the CSRF-protected server-side brick preview. Markers are then connected to the same editors as stored bricks; errors appear on the block. In the meantime, changed data is rendered again.
- Image selection, drop and blank update placeholders, previews and contextual menu actions immediately in the common image handler.
- Bricks' internal destination selection for rich text, link and image editing, and link fields stores document links as `/_tonkago/document/{id}` and asset links as `/asset/{id}`; the public document route redirects only published destinations to the current site-dependent URL; existing URLs remain unchanged.
- AutoSave: debounced draft-write into the private draft; explicit saving generates the version (deduplication via content hash) and reads the save-time values from the iframe DOM (editor principle: state in the iframe, dirty flags in the studio).

## 8. Styling

SCSS with partials per component — see [docs/styles.md](styles.md). Design tokens (`--tonkago-*`) live in `_variables.scss` and are adapted to the logo range (espresso/caramel/amber).

## Bundle translations

Core converts `tonkago.LabelProvider` labels to `studio` entries named `bundle.<key>.<English label>`. Keep English source labels stable because changing them creates new keys. Go templates can bind `bundle.Translator(r)` to `t` for the request. Native Studio modules use the existing Studio function via `sdk.t("bundle.shop.Orders")`. The filter derives bundle names from stored keys. No separate database table or startup import is required.

Run `tonkago translations install` after installing or updating bundles. This adds missing entries and keeps saved edits. In Studio, open **Translations**, select `studio`, then choose **Bundle · <name>**. Edit a cell, save and reload the affected view. The explicit `--overwrite` option resets existing catalog entries across bundles and Core.

## Website limits for roles

In Studio, open **Roles**, choose a role and select its websites under **Limit this role to websites**. Sites need a configured root document. Save the role and assign it under **Users**. For an individual exception, assign a separate role to just that user.

Leaving the list empty preserves access to all sites within the existing workspace grants. Selecting a site grants no extra rights. The deepest matching root determines the site. For example, grant editing on A and reading on B with two roles, each with its own document workspace. Roles add their grants together. Check every membership for broader rights. Administrators retain full access.

The selection covers document paths and features that check website permissions. Manage shared objects and assets with explicit workspace paths. Keep user administration and system settings in unrestricted roles. Restricting a role does not create a separate tenant or database.

## Dashboard shortcut

Activate the TonkaGo logo at the top of the left rail with a click, Enter or Space. Studio opens or focuses the Dashboard tab and keeps unsaved editor tabs open.

## Role workspace paths

In a role, add a row under **Workspace Documents**, **Workspace Assets** or
**Workspace Objects**. Drag an item or folder from the corresponding tree
onto the path field. You can also use the picker or type a path. Review
the permissions and save the role. Paths are stored as prefixes. Review
them after moving or renaming an item or folder.

All three groups use the shared `ReferenceInput` with `editablePath`.
The grant's element type sets `fixedKind` for the picker and drop target.
The existing document, asset or object API resolves the ID. Saving waits
for pending selections. Late results cannot replace manually edited paths
or update a different row.

## Event log

EventLogTab reuses DataGrid, column profiles and DateTimePicker. The applied
query stays fixed during pagination. The API enforces access and filters
records before returning each page. The browser converts the inclusive end
date to the next local midnight. Each row resolves `eventlog.message.<name>`
through the Studio translator and falls back to the technical event name.
The user column falls back to the recorded ID. JSON is formatted on expansion.

The event log uses the shared Studio catalog for recycle bin events. Explicit restore and purge successes use the success style. The common failure rule covers both failure events.

## Log downloads

The event, error and email logs share LogFooterTools in the action footer.
Each download requests fresh pages with the applied filters and the grid's
cursor rules. CSV uses the visible column profile and the asset grid's CSV
escaping. JSON keeps the original list records. Email downloads never
request message bodies, parameters or attachments. Closing the tab cancels
the download. A failed page produces no partial file.

## Translation language filter

The translation language filter uses StudioCheckbox. In tab content, a label with a direct checkbox child defaults to a horizontal row. The low-specificity rule lets grids and bundles override spacing. Ordinary fields keep their stacked layout and studio-switch keeps its own styles.

## Named translation placeholders

Use `t("common.page_of", { page, pages })` for a complete message. Studio and `sdk.t` substitute own properties once, after selecting the language. Unknown names and double-braced tokens stay intact. Tree and grid pagination share one message. Import summaries and row errors each use a complete translation so languages can change the order of values.

## Document cache controls

`PageCachePanel` in `DocumentTab.tsx` uses the existing settings sidebar,
switch, confirmation dialog and toast stack. `documentCache` uses the
generated `PageCache` contract and the shared API client. The server
returns permissions and the cache reason for the saved version. Action
buttons use these permissions. Server authorization is repeated on every
request. The publish preference belongs to the tab, outside document
settings and autosave. Only a successful interactive publish starts the
optional warm request. It has its own error handling so a warm failure
does not retry publication. Translation keys use `documents.cache_*` in
the five Studio catalogs. See the [editor guide](../README.md#managing-cached-pages).

## Folder grids and document editing

`ElementGrid` shares the header, toolbar and pagination layout across documents, assets and objects. Each host supplies its own actions and filters. Embedded object grids keep their external footer. Document folders use `DataGrid.clientPage` after local sorting. Assets and objects keep server pagination. Browser checks in `tests/folder-grid-browser.html` and `tests/asset-folder-browser.html` cover profile isolation, opening rows and paging.

Document folders expose the existing edit panel as **Overview**. Their sidebar has only the navigation section (name, title, hide), and the footer only **Save**: a folder is always live. All three trees use `useLocateBranch` to select a page after children load and `useLocateTarget` to scroll and briefly highlight the row. The first row is always the page at `/`, never the home page of the default site: that one can sit further down. It can be locked like other pages, but moving and deleting stay disabled without a lock. It follows the same ancestor chain.

`AssetGridTab` supports global and direct-child queries. Both views hide the CSV controls through `showCSVExport`. The handlers remain available in the component. Folder views keep
their own profile key and translate old list column names. The global asset grid and
asset folders offer tiles through the same component: `useGridView` stores the
choice and supplies the button, `FolderTiles` draws the previews. Header, type
filter, view button and pager keep their place, only the column chooser is left out.
The browser check in `tests/asset-folder-browser.html`
uses a simulated paged API.

`WorkspaceTabs` uses one confirmation for the close button and context menu.
The editor queues deletion of the current user draft after in-flight writes
and disposes the queue to prevent late autosaves. A missing draft is normal
before autosave. Other errors keep the tab open. Explicit saves remain.

`brickDrop.ts` delegates brick drags inside the preview. The line and drop
use the same midpoint calculation. Existing bricks move within their area.
New entries still pass the area rules. Run `tests/brick-drop-browser.html`
via Vite to check placement and edge scrolling.

## Shared components for native modules

The [UI catalog](sdk-ui.md) in `src/studio/sdk/studioUi.ts` is an explicit list of public component references and dialog functions. Studio editors import the implementations directly. Native modules receive those same references in `sdk.ui`. Keep the public properties compatible throughout UI v1. Extend the identity tests when publishing another component.

Studio loads the registry for the signed-in user before importing the native SDK. Module tabs also use the workspace lazy loader. Pending registry and import results are checked before starting another module after the session changes. A module already executing owns its async work. Check current permissions on every server request.

Specialized controls still exist. Examples include the inline grid cell editor, login language picker, two property selectors, two thumbnail variant selectors and the document editor's portal menu. An iframe is an independent document and does not inherit React components.

## Concurrent editing

`useEditLock` checks the active element on activation, window focus and
every 30 seconds while visible. A rejected acquisition or renewal refreshes
the owner in `EditLockBanner`. A read-only visit from another tab of the
same account does not claim the existing lock for release on close.

DocumentTab keeps the loaded `base_version` through queued writes and
advances it only after successful save, publish, restore or a fresh load.
An HTTP 409 leaves local edits available for comparison. ObjectTab uses
the object version for its own save flow. Do not automatically retry a
conflict with a fresh version number. An account shares its private draft
across tabs, and independently saved properties remain separate.

### Compiled email templates

The email selector identifies site/emails/*.inky.html with the Foundation Inky prefix and saves the unchanged template path. Core renders the compiled HTML for editing, preview and delivery. The browser edits the declared fields. The project owns the source, CSS and compiler. No browser compiler or external service is needed.

## Shared footer menus and long-running actions

`FooterMoreMenu` renders one recursive item model. Each editor supplies
its own actions, labels, optional icons and nested children. The top layer
keeps submenus visible outside scrollable editor panels while preserving
DOM ancestry for `useMenuNavigation`. The positioning helper measures the
actual panel, flips at the right edge and clamps it to the viewport.

Document language actions use the existing prompt, StudioSelect and
ElementSelector. The SDK exposes `chooseDocumentLanguage` and `actionProgress`.
The progress dialog can be dismissed without cancelling the request.
Final messages are also shown through the toast system. Keep provider
selection and translation policy in the responsible bundle.

## v0.2.0-beta.1

Studio targets Admin API v1 and the existing plugin SDK v1. Build independently
with `bun install --frozen-lockfile && bun run build`. To refresh generated
types and labels, export `TONKAGO_CORE_DIR` pointing to a matching Core
checkout before `bun run codegen && bun run build`. Review generated diffs
before release. The checked-in schema and catalog support standalone builds.

## Studio language catalogs

Edit `translations/studio-*.csv` here and run `bun scripts/build-catalog.mjs`.
Commit the generated English fallback alongside the CSV files. Tag the
`translations` Go module with a `translations/vX.Y.Z` tag and update the
Core dependency for the server installer. Run `tonkago translations install`
after deploying to preserve local overrides. Bundles ship their own catalogs.

## Mail permissions

Roles list configured profiles under SMTP. Grant only the profiles an
editor may use, together with the appropriate website and content rights.
The website dialog and default website settings share a selector when
multiple allowed profiles exist. Empty means inherit. Studio never needs
the SMTP credentials. A hidden selector does not grant permission to send.

## Passkey options

Studio unwraps `options.publicKey` for registration and sign-in. It decodes the base64url challenge, user ID and credential IDs before calling the browser. Core verifies the result against the session and configured origin. Set `TONKAGO_WEBAUTHN_RP_ID` to the domain and `TONKAGO_WEBAUTHN_RP_ORIGIN` to the exact HTTPS origin without a path.

Password login can return HTTP 200 with `two_factor_required`. Studio waits for a verified second factor before opening the workspace. Registration passes a user-defined name to Core. Studio suggests a numbered name, adds a suffix for duplicates and shows the stored label before removal. Existing credentials keep their original names.

Redirect targets keep the link and edit action separate. The pencil sends a DataGrid focus request with the row ID and target column. The same inline editor handles keyboard and touch input. Press Enter or leave the field to save.

Sign-in reads username and password through FormData on submit. Keep these fields uncontrolled so asynchronous options and translations preserve autofill even without input events. Other password editors still use controlled values.

**Suggestions for images:** Bundles add a tool with `registerAssetTextTool` (Core `Integration.AssetTextTools`). `AssetSuggestDialog` sends one request when it opens. `assetSuggestions.ts` accepts only known languages, fields and tags. Texts go into the metadata form, chosen tags are assigned at once.

## Repeated field controls

The iframe loads editorToolbar.css as an external asset shared by bricks and blocks. editableBlock.ts binds the server-rendered rows, copies the inert template on insertion, replaces its ID placeholder and registers child markers with the existing field widgets. Moving rows preserves their IDs and live nodes. A single change updates the ordered IDs and removes discarded row fields from the flat editable state.

## Fixed snippet references

Edit-mode markers with `data-tonkago-fixed-snippet` render a single open action around a read-only fragment. The iframe opens the referenced document through the Studio tab router. The page draft does not own the reference or its child fields. Regular snippet pickers retain their own selection and drop handlers.

## Log filters

ErrorLogTab loads available bundle keys from the first API page independently of
the other filters. Origin is applied before pagination. Reset returns to all
sources. System includes entries without a bundle key. A Core without the
bundles attribute keeps the previous UI. Event and email views are unchanged.
EventLogTab requests visible bundle keys on the first page and collects keys from visible rows on older servers.
