# TonkaGo Studio

The editing interface of the CMS [TonkaGo](https://github.com/TonkaGo/TonkaGoCore):
edit pages directly in the preview, manage media, maintain structured data. Empty inline rich text fields keep a clickable editing area, including in email layouts. Long input measurements stay outside the preview scroll area.
Everything in one window with tabs.

In the Dependencies tab, use the selector beside the total to change how many entries appear per page.

![Page in the document editor: page tree on the left, the page in the middle, settings on the right](docs/images/dokument-editor.png)

Hover over the page quality icon in the footer or select it to keep the checks open.
The metadata score updates as you edit the SEO title, description and visible navigation name.
Choose **Check links and content** to review links and empty fields.
See [editor checks, scheduled releases and system health](docs/editor-checks.md).
These checks are advisory and never block publishing.

![Page quality in the footer of the English contact page with all three checks passed](docs/images/page-quality.png)

**Contents:** [Getting started](#getting-started) · [Guide](#guide) ·
[Keyboard shortcuts](#keyboard-shortcuts) · [Common questions](#common-questions) ·
[Development](#development) · [Extending with bundles](#extending-with-bundles) ·
[Documentation](#documentation)

## Colour styles

Choose the colours of the Studio for your account:

1. Open the avatar menu at the bottom left and choose your profile.
2. Go to **Workspace → Colour style**. Each preview shows the light colours on
   the left and the dark colours on the right.
3. Click a style. It applies at once, without saving.

TonkaGo, Espresso, Slate, Forest, Berry and Graphite are always available,
unless your project offers company colours only. The choice belongs to your
account in this browser and does not change the website or other users. Dark
mode is a separate switch and works with every style.

### Company colours

Developers add styles in `config/studio.yaml` of the project and restart the
CMS. No Studio build is needed:

```yaml
studio:
  default: acme          # for users without a choice, and the login page
  hide_builtin: false    # true offers only the styles below
  styles:
    - key: acme
      name: Acme
      accent: "#0a7d5a"
```

One accent colour is enough. The Studio computes surfaces, text and hover
colours for light and dark mode and keeps text on the accent readable (WCAG
AA). The Skeleton contains a complete example in `config/studio.example.yaml`,
the TonkaGoCore deployment guide describes every setting.

The file accepts style names, known colour names and values of the form
`#rrggbb`, nothing else. CSS, addresses and scripts are refused at the start,
so a style cannot load foreign content. Only who deploys the project can change
the file, not Studio users. Do not put anything confidential in it: the login
page reads the styles.

## Dark mode

Open the avatar menu at the bottom left and choose **Dark mode**, or use
the switch under **My profile → Workspace**. Choose **Light mode** or the
same switch to go back. The change applies immediately, including
open bundle pages using the shared stylesheet. Website and email previews
keep their own styling.

The choice is local to this browser, installation origin and user ID.
Each account starts in light mode. Tabs for the same account stay in sync.
Clearing browser storage resets the choice. No new permission is required.
See [Studio styling](docs/styles.md#dark-mode) for bundle integration.

## Managing cached pages

Open a page, then open **Settings → Content → Static page generator**.
The cache section shows the saved mode for the primary domain, the last
known generation time and any known reason that prevents caching.
A missing timestamp can also mean the automatic entry has expired.

- **Regenerate published page** immediately rebuilds the public version.
  Unsaved edits and drafts stay private.
- **Clear page cache** marks this page stale. Its next eligible public
  request rebuilds it.
- **Clear site cache** asks for confirmation and affects the named site.
  The existing global maintenance action remains separate.
- **Warm after publishing in this tab** is off by default. Turn it on
  once per open document tab to request a fresh render after a successful
  publication from the editor. Closing the tab resets the choice.
  A failed warm-up leaves the publication intact.

Page actions require view and publish rights for the document. Clearing
a whole site also requires settings management on that site. The last
generation time records when HTML was written. It does not guarantee
that the version is still current. A browser can reuse cached HTML for
up to 60 seconds.

## Getting started

The studio belongs to the core and is served by the core server under `/admin`.
You do not need to install it on its own.

1. Install TonkaGo: [Docker quickstart](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/deployment.md#quickstart-fresh-server-docker).
2. Create a user. The password comes from the environment variable
   `TONKAGO_USER_PASSWORD`, never from the command line:

   ```bash
   tonkago user create anna anna@example.com "Anna Example" --admin
   ```

   In Docker: `docker exec -e TONKAGO_USER_PASSWORD <container> /app/tonkago …`
   (set the variable in your shell first).

3. Load the translations of the interface, and repeat this after every update:

   ```bash
   tonkago translations install
   ```

4. Open `http://localhost:8080/admin` and sign in.

The interface is available in German, English, French, Italian and Spanish.
Every person chooses the language in their profile, independently of the
languages of the website.

## Guide

### Opening tabs

The dashboard loads with the Studio. Editors and administration views load
when you first open them. A short loading message can appear on a slow
connection. Restored background document tabs wait until you select them
before requesting an edit lock. Once opened, a document stays mounted as
you switch tabs, preserving its editing state.

**Many tabs:** Scroll the tabs with the mouse wheel or a finger. When some are out
of view, an arrow at the right lists them; choose one to jump to it.

![Two pinned tabs and the list of the tabs that are out of view](docs/images/tabs.png)

**Pinned tabs:** Right-click a tab and choose **Pin tab**. Up to four tabs stay in
front while the others scroll, also after you sign in again. In the background a
pinned tab shows only its icon, or its name as well if two pinned tabs share an
icon. A click on the pin releases it. **Close other tabs** and **Close all** leave
pinned tabs open.

If a tab fails to load just after a deployment, save any unsaved work in
other tabs before refreshing the browser.

### Layout of the studio

| Area | Purpose |
|---|---|
| Bar on the far left | documents, assets, objects, administration, search, profile |
| Tree | content of the selected area; right-click opens the actions, dragging moves |
| Tabs | every open element has a tab and its own address |
| Footer | save, publish and further actions |

Every element has icons for properties, versions, schedule, dependencies, notes
and tags. Which ones appear depends on the element.

### Edit pages

1. Right-click in the tree under **Documents** and create a page. It always lies
   below another page.
2. Choose the template on the right under **Content settings**. A controller of
   your project stands above it and can bring its own template, see
   [controllers](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/controllers.md#who-chooses-the-view).
3. Click texts directly in the preview and write. For formatted text, the
   toolbar appears next to the field.
4. Insert bricks with **+ Block**, for example image, gallery, video or grid.
   Bricks can be moved, copied and cut.
5. Drag images and links from the tree into the fields, or search for them in
   the selection. You can also crop images there.
6. **Save draft** stores the current state without showing it. **Save &
   Publish** puts it online.

Drag the left edge of the right sidebar to make it wider or narrower. The width
applies to all editors; a double-click resets it. The tree on the left can be
resized at its right edge in the same way. The browser remembers both widths.

On the right you also find the language, SEO and navigation of the page. The eye
in the icon bar above the page opens the preview in phone, tablet and desktop
size.

**Save documents automatically** stores a private draft while you work, not a
version. If the draft differs from the page the next time you open it, the
studio asks whether you want to continue or discard it. You can turn this off in
the system settings.

### E-mails

For the optional Dispatch example, select **Foundation Inky - Dispatch** under E-mail template and save. Edit the headline, story, team update and tip in the layout. The subject also supplies the inbox preview text. The project developer can change the design and sample button URL in inky/dispatch.html and rebuild with ./inky/build.sh.

1. Create a document of the type **E-mail** in the tree and design its content.
2. Enter subject, sender, recipients, CC, BCC and reply address on the right
   under **E-mail settings**. Without a sender, the sender of the website
   applies. "To" is the default recipient, for example your team.
3. **More → Send test** sends the e-mail to a test address. **Send e-mail now**
   in the e-mail settings sends it to the recipients you entered.

**Administration → Communication → E-mail log** shows every e-mail sent, with
parameters and preview. How many are kept is set in the system settings under
**Versions**.

### Work together

- **Edit lock:** Whoever starts to edit locks the element. Others see who is
  working on it and can take over the lock.
- **Versions:** Every save and every publish creates a version. Older states can
  be viewed and restored.
- **Schedule:** Publish, unpublish, delete or publish a chosen version at a fixed
  time (UTC).
- **Notes and recycle bin:** Notes sit directly on the element; deleted elements
  can be restored.

### Media

Drag files into **Assets** to upload them. The upload continues in the
background. The image editor crops, rotates and mirrors and saves the result as
a new version; the original is kept.

Every edit saves the picture again. The version history therefore marks each
uploaded file with a lock and **Original**. The automatic cleanup never deletes
these. Deleting one by hand asks first and needs the delete right.

![Version history of a photograph with two uploaded originals](docs/images/version-originals.png)

Thumbnails for the website are set up under **Administration → Media**: size,
crop, format, quality and separate variants for small screens.

The metadata of a file include its **Licence** and the last valid day. Notices on the
asset page show a licence that ends within 30 days or has ended, and other files with
the same content. The list filters by both.

**More > Time-limited link** opens a page draft, an email or a file without an account.
The dialog lists the active links, creates new ones with an end date and an optional
password, and ends them. The address is shown once.

### Structured data

Recurring content such as products, people or events is stored as objects. A
class defines their fields.

![The class WalkingRoute with its fields and basic settings](docs/images/klassen-editor.png)

1. **Administration → Structure → Classes**: create a class, add fields with a
   right-click and arrange them by dragging.
2. Create entries under **Objects**.
3. The table shows many objects at once: filter, sort, choose columns, export and
   import as CSV.

In the settings of a field, **Minimum**, **Maximum**, the number of characters and a
**Pattern** limit its value. The rules are checked when publishing. **Counts for
completeness** adds a field to the percentage that the object editor and the table
show for each language. Required fields always count.

Object lists use server-side filtering and pagination. Counts respect
workspace permissions. In the object editor, the layout controls spacing
between rows, including grouped fields and tabs. Ordinary forms without a
row gap keep their default label spacing.

### Administration

![Administration menu with the Structure group open](docs/images/verwaltung.png)

| Group | Content |
|---|---|
| Configuration | System settings, Website settings, schema export and import |
| Structure | Classes, Field collections, Select options, Quantity values, Tags, Predefined properties |
| Localization | Languages, Translations (export as CSV or XLIFF, import of both) and Translation status |
| Users & rights | User administration, Roles & rights |
| Media | thumbnail configurations for images and videos |
| Communication | E-mail log, Notes |
| SEO | robots.txt |
| Maintenance | Recycle bin, Redirects, Routes, Cron Jobs, Event log, Clear cache |

Every person only sees what their roles allow. Installed bundles add their own
entries, for example Newsletter under "Communication".

Right-click an entry you use often and choose **Pin to sidebar**. The selection
applies per person.

### Profile and sign-in

In the profile you change the language, personal data and password, and set up
passkeys or two-factor sign-in. Sign-in with a company account (OpenID Connect)
is enabled by the operator, see
[Authentication](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/deployment.md#authentication-oidc-passkeys-second-factor).

## Keyboard shortcuts

On a Mac, use Cmd instead of Ctrl, except in tables.

| Shortcut | Effect |
|---|---|
| Ctrl + K | search all content |
| Ctrl + S | save in settings and profile |
| Alt + F10 | in a text field: go to the toolbar, Esc goes back |
| Ctrl + Enter | submit an AI prompt or a note |
| Home / End | in tables: first / last column, with Ctrl first / last cell |

## Common questions

**I see keys such as `dashboard.title` instead of text.**
Run `tonkago translations install` and reload the page.

**A menu entry is missing.**
Either the right is missing (**Roles & rights**) or the bundle is not installed.

**Pasted text loses its formatting.**
This is intended: for security reasons, the clipboard is inserted as plain text
only.

**I cannot edit the page.**
Someone else has locked it. The notice at the top names the person and offers to
take over the lock.

**The studio still shows the old state after an update.**
Reload the page without the cache. If you build your own images, the studio has
to be built with them.

**Is there inheritance between objects?**
Yes, but it is experimental. Turn on **Allow object inheritance** in the class.
An object you create below an object of the same class then takes over its
values, and you overwrite single fields.

## Development

React 18, TypeScript, Vite, Zustand and SASS. The build uses
[Bun](https://bun.sh).

```bash
git clone https://github.com/TonkaGo/TonkaGoStudio.git
cd TonkaGoStudio
bun install
bun run dev          # http://localhost:5173/admin/
```

The dev server forwards `/admin/api/v1` to a running core on
`http://localhost:8080`. If that core runs without HTTPS, it needs
`TONKAGO_COOKIE_SECURE=false`, otherwise the sign-in fails. Pages of bundles are
only available through the core, not through the dev server.

| Command | Purpose |
|---|---|
| `bun audit` | check the locked dependency versions against published advisories, also run by CI |
| `bun run dev` | dev server with hot reload |
| `bun run typecheck` | check types |
| `bun run test` | run the unit tests |
| `bun run build` | translations, type check and production build to `dist/` |
| `bun run codegen` | generate API types from the Core; set `TONKAGO_CORE_DIR` to its folder |
| `bun scripts/extract-i18n.mjs` | all translation keys in use as CSV |

### Project structure

```
src/
├── main.tsx          entry point
├── App.tsx           routes: sign-in, session guard, layout
├── api/              typed API calls, schema.d.ts is generated
├── styles/           SASS, design tokens, plugin-ui.scss for bundle pages
└── studio/
    ├── features/     feature areas: documents, assets, objects, schema, administration …
    ├── workspace/    tabs and their addresses
    ├── tree/         trees for documents, assets and objects
    ├── ui/           reusable building blocks and dialogs
    ├── sdk/          interface for bundles
    ├── i18n/         translations of the interface
    └── auth/         sign-in and session
```

### Contributing

- Never hard-code texts. Use `t("area.key")` and add the key to
  `translations/studio-*.csv`.
- Use the existing building blocks in `ui/`, see
  [Conventions](docs/conventions.md).
- Run `bun run typecheck` before you commit.

### Delivery

The core serves the built studio from the folder `TONKAGO_ADMIN_DIST_DIR`. The
Each version tag publishes the finished files as `ghcr.io/tonkago/studio:<version>`:

```dockerfile
COPY --from=ghcr.io/tonkago/studio:<version> /dist /app/admin-dist
```

The Go module `github.com/TonkaGo/TonkaGoStudio/translations` brings the texts in
the same version. `scripts/upgrade.sh studio` in the Skeleton raises both.

To publish a version, raise `version` in `package.json`, add it to `CHANGELOG.md`
and tag the merged commit with the same number, for example `2026.12.0`. The
workflow adds the tags for Go. Raise `minCore` when the Studio uses something that
an older Core does not have.

## Extending with bundles

Bundles are Go modules that the project compiles in. In the studio they can:

- add their own menu entries and pages, also in existing groups,
- add tabs, context menus and editor actions,
- build native React views with the [shared Studio UI catalog](docs/sdk-ui.md) and the [reading list example](examples/readinglist/studio-module.js),
- provide cards for the dashboard.

Bundle pages in an iframe use `/admin/plugin-ui.css` and can opt into [shared React controls](docs/sdk-ui.md#controls-in-bundle-pages) without installing React.
Everything else is in the
[bundle documentation](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/bundles.md).

## Documentation

| Document | Content |
|---|---|
| [Architecture](docs/architecture.md) | structure, routing, state, API, editor |
| [Conventions](docs/conventions.md) | patterns for code, API calls and components |
| [Styles](docs/styles.md) | SASS structure and design tokens |
| [Editables](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/editables.md) | editable fields in templates |
| [Operation](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/deployment.md) | installation, configuration, updates |

## License

PolyForm Shield 1.0.0, see [LICENSE](LICENSE). The name "TonkaGo" is a trademark, see [TRADEMARK.md](TRADEMARK.md).

## Bundle translations

Run `tonkago translations install` after installing or updating bundles. This adds missing entries and keeps saved edits. In Studio, open **Translations**, select `studio`, then choose **Bundle · <name>**. Edit a cell, save and reload the affected view. The explicit `--overwrite` option resets existing catalog entries across bundles and Core.

## Website limits for roles

In Studio, open **Roles**, choose a role and select its websites under **Limit this role to websites**. Sites need a configured root document. Save the role and assign it under **Users**. For an individual exception, assign a separate role to just that user.

Leaving the list empty preserves access to all sites within the existing workspace grants. Selecting a site grants no extra rights. The deepest matching root determines the site. For example, grant editing on A and reading on B with two roles, each with its own document workspace. Roles add their grants together. Check every membership for broader rights. Administrators retain full access.

The selection covers document paths and features that check website permissions. Manage shared objects and assets with explicit workspace paths. Keep user administration and system settings in unrestricted roles. Restricting a role does not create a separate tenant or database.

## Dashboard

The dashboard is the start page with the number of documents, assets and objects and the latest changes. Its address is `/admin/dashboard`. A click on the TonkaGo logo at the top of the left rail opens it at any time and keeps unsaved editor tabs open.

Administrators also see the server at the bottom:

- **Database:** its size and the largest tables.
- **Memory, processor and disk:** the current load, refreshed while the dashboard is visible. The second colour in the bar is the share of TonkaGo itself, without the database. For the disk these are the files in the data directory, counted again every ten minutes. These three are available on Linux only.

Other users do not see this part, and the server refuses the request.

## Role workspace paths

In a role, add a row under **Workspace Documents**, **Workspace Assets** or
**Workspace Objects**. Drag an item or folder from the corresponding tree
onto the path field. You can also use the picker or type a path. Review
the permissions and save the role. Paths are stored as prefixes. Review
them after moving or renaming an item or folder.

## Event log

Open **Administration → Logs → Event Log**. Enter an event name such
as `document.*`, a username or ID, a bundle key, a site key or a date range.
Apply the filters together or reset them to see all permitted events.
Dates include the final day in your browser time zone. Older events may lack
site or bundle keys. Expand details for the raw record. Green indicates a known
success and red indicates a failure or denial. Other events are informational.

Administrators also find **Administration → Logs → Error Log**. It lists
warnings and errors of the server; equal messages of a day share one row with a
counter.

Administrators can review successful and failed restores and permanent deletions in the event log. Filter by `security.recycle_*` and expand a row for its recycle bin ID.

## Translation language filter

In Translations, open the language filter and click anywhere on a language row to show or hide its column. Keyboard users can focus the checkbox and press Space.

## Named translation placeholders

In Translations, keep names such as `{page}` and `{pages}` in every language. Move or repeat them as needed. A missing value leaves its placeholder visible. For example, `Page {page} of {pages}` becomes `Seite {page} von {pages}` in German.

## Reference and storage indicators

Administrators can sort **Linked** in the asset and object grids and measure storage in System settings. See [reference and storage conventions](docs/conventions.md#reference-and-storage-indicators).

## Folder lists and columns

Open a document or asset folder in **List** view and select **Columns**.
Visibility, order and the folder view are saved to your profile. Object
folders also support class-specific layouts. See [grid conventions](docs/conventions.md#grid-profiles).

## Folder grids and document editing

Asset, document and object tables fill the width directly below the toolbar.
Double-click an editable cell or press Enter to edit it. Confirming a change saves it immediately.

Document folders open in list view by default. Choose **Tiles** to switch views. Studio remembers your choice per folder and profile. Use the type filter and search together to narrow the list. Each page shows up to 25 entries.

Use **Overview** in a document folder to return from Properties or Notes to the saved list or tiles. **Locate in tree** clears the sidebar search and opens the page containing the selected item.

Asset folders use the asset grid by default. Switch to tiles at any time.
Upload files directly and download individual assets or ZIP archives.
When closing an edited document, cancel to keep editing or confirm discard
to remove the private draft and close. Drag a brick to the insertion line.
Keep the pointer near the preview edge to scroll.

## Form controls

Studio uses shared text fields, checkboxes, switches and dropdowns in feature editors. Choosing the current dropdown option again preserves dependent values. In the tag dialog an empty name shows a translated error after focus leaves the field. See [form conventions](docs/styles.md#shared-form-controls).

Every import uses the same file field: drop a file or select it. It names the
allowed types and the largest size and refuses other files at once. The server
checks each upload again.

![File field that names the allowed types and the largest size](docs/images/file-field.png)

## Buttons and pagination

Standard actions use `StudioButton`. Busy actions show progress and block repeated clicks. The grid, sidebar trees, translation editor and element selector share `StudioPager`. See [button and pager conventions](docs/styles.md#buttons-and-pagination).

## Dialogs and context menus

Delete confirmations start on **Cancel**. Use the arrow keys to move between menu items and Home or End to jump to the first or last available action. Right opens a submenu. Left returns to its parent. Escape closes the active submenu, menu or dropdown before the surrounding dialog. See [dialog and menu conventions](docs/conventions.md#dialogs-and-menus).

## Drag and drop

A line marks insertion before or after a row. A solid outline marks a compatible target. A dashed red outline marks an incompatible target. Hold the pointer near the top or bottom of a scrollable list to scroll. The existing move buttons remain available for ordered references and bricks. See [drag conventions](docs/conventions.md#drag-and-drop-feedback).

## Concurrent editing

Start editing to acquire the element lock. If another editor is named in
the banner, coordinate with them before taking over. If the server reports
a newer version, copy local changes before reloading. See the
[editor lifecycle](docs/architecture.md#concurrent-editing).

## More menus and language versions

Documents, assets and objects use `FooterMoreMenu`. Point at a group
or use the right arrow to open a side panel. Use the left arrow to go
back. Document translations can be linked, opened or detached under
**More → Translation**. Save language changes before linking.
Bundle actions can request a destination language and report progress.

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

Passkey registration and login require a configured HTTPS domain. See the [browser integration](docs/architecture.md#passkey-options).

Editable field names use isolated Studio typography inside the preview. See [Styles](docs/styles.md).

Name each new passkey in your profile. When a password login asks for a second factor, complete it with the registered passkey or an available email code.

In Maintenance → Redirects, use the pencil beside a destination to edit it on touchscreens. Tap the URL to open it.

The sign-in form supports browser and password-manager autofill, including entries filled before language resources finish loading.

Bundle section links use the shared, horizontally scrollable Studio navigation with touch and wheel support. See [navigation styles](docs/styles.md#bundle-section-navigation).

The object editor aligns its language selector with the object path. See [picker styling](docs/styles.md#object-language-selector).

Open the status icon between **More** and the object path to check saved completeness by language. A warning marks missing or invalid fields. Press Escape or click outside to close the panel.

![Saved completeness by language in the footer of a team object](docs/images/object-completeness.png)

See [thumbnail watermarks](docs/architecture.md) for text and image options in the thumbnail editor.

## Repeated document fields

The block editor uses stable item IDs. The top plus inserts at the beginning and each row has an insert-after button, a drag handle and keyboard-accessible movement buttons. An optional label names the items in the editor, and blocks can be nested. Optional min and max bounds apply to Studio publication. Drafts can retain out-of-range content.

## Editing shared snippets

Click a fixed snippet or activate its pencil button to edit the source in a separate Studio tab. The page keeps its assignment from the template or inherited property. The eye toggle shows the field name.

## Log filters

Administrators can filter the error log by source when the Core supplies source names.
Event and email logs remain separate.
The separate event log has a searchable bundle selector.
