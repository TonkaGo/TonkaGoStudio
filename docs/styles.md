# Studio styling

SCSS structure of the TonkaGoEach component has its own partial — new components get a new file, not attachments to existing ones.

The Dependencies footer keeps the page size selector and its caption on one line. The pair can wrap below the total on narrow screens. StudioSelect gets its accessible name from ariaLabel.

Use the shared FooterStatus component for editor status details. Page quality
supports mouse hover, click, keyboard activation and touch. Escape dismisses
the panel. Object completeness uses explicit activation and saved values.

## Table of contents

1. [Structure](#1-structure)
2. [Import order](#2-import-order)
3. [Design tokens](#3-design-tokens)
4. [Adding a component](#4-adding-a-component)
5. [Rules](#5-rules)

## 1. Structure

```
src/styles/
├── main.scss                # Entry: imported locally in a fixed order
├── _variables.scss          # Design tokens (--tonkago-*), logo range
├── _mixins.scss             # focus ring, card, reset list, tree branch, narrow
├── _base.scss               # Reset + element defaults (body, a, button, input)
└── components/              # Partials per component, grouped by area
    ├── _app-shell.scss      # Studio Frame: Header, Icon-Rail, Sidebar, Workspace
    ├── _login.scss
    ├── _tree.scss           # Trees, context menus, drag tapes, lock markers
    ├── _tabs.scss           # Tab bars
    ├── _forms.scss          # Generic Tab Content: Actions, Forms, Tables
    ├── _action-footer.scss  # common lower action bar
    ├── _plugin.scss         # Plugin Workspace and Iframe
    ├── _document-editor.scss# Seiten-Editor, Vorschau, Link-Editor
    ├── documents/
    │   └── _document-versions.scss # Version timeline + preview stage
    ├── _asset-editor.scss   # Asset tab, email body
    ├── _class-editor.scss   # Class Editor + Layout Designer
    ├── _admin-area.scss     # Voice chips, admin navigation
    ├── _grids.scss          # Asset/object grids + Grid 2.0 (selection, columns)
    ├── _modals.scss         # Dialogues, Create/Site-Modals
    ├── _layout-editor.scss  # Brick layout editor in iframe
    ├── _element-extras.scss # Extra case: tags/notes/dependencies/schedule
    ├── elements/
    │   ├── _element-properties.scss # Property lines + picker/custom footer
    │   └── _properties-table.scss   # common inline table (all areas)
    ├── administration/      # reserved for own administrative parts
    ├── _notifications.scss  # Bell + Inbox
    ├── _search.scss         # Search modal + element selector
    ├── _workflow.scss       # Workflow status cards
    ├── _edit-lock.scss      # Edit-Lock banner
    ├── _icons.scss          # Material symbol @font-face + .material symbol
    ├── _translations.scss   # Export/import forms
    └── _wysiwyg.scss        # Rich Text Editor (Iframe)
```

## 2. Import order

The Mixin `tree-branch` standardizes indentation and connecting lines of the class structure, side, asset and object trees. In the navigation trees, the connecting line is centrally below the fold-out column; the first entry level has no connecting line and no additional indentation. The always visible section header and the virtual root node are at the left edge without a fold-out column.

`main.scss` imports the parts in sections (shell, plugins, administration, editors, elements) in **fixed order** — CSS cascade and specificity remain stable as a result. New parts are inserted in the appropriate area, not attached. Each partial starts with the two `@use` lines on the tokens; the path follows the folder depth:

```scss
@use "../variables" as *;         // components/_<name>.scss
@use "../../variables" as *;      // components/<area>/_<name>.scss
@use "../mixins" as *;
```

## 3. Design tokens

All colors, radii, distances and fonts run via `--tonkago-*`-Custom Properties in `_variables.scss` (palette from the logo: Espresso `#33241a`, Caramel `#b86828`, Amber `#e09040` on warm cream). **No hard-coded colors in component styles** — new colors belong as tokens in `_variables.scss`.

Controls use the locally bundled material symbol font, in React about `Icon`, in the document preview of the iframe styles injected there. The symbols inherit the color of the control; icon buttons are given accessible captioning. Studio dialogues use the common header, body and footer styles in `_modals.scss`; only technical content and sizes are designed separately.

### Colour styles

The profile page offers colour styles per user and browser.
`src/studio/ui/studioStyles.ts` lists the shipped ones and computes the
`--tonkago-color-*` values of a style from one accent colour, for light and
dark mode. `tests/studioStyles.test.ts` checks the contrast of each style.
The style `tonkago` is the palette of `_variables.scss`.

Administrators choose the default in the system settings (`studio.style`);
`TONKAGO_STUDIO_STYLE` takes precedence and locks the field.
Developers add company colours in `config/studio.yaml` of their project,
without a Studio build. See "Studio colour styles" in `docs/deployment.md`
of TonkaGoCore. Components must use the colour properties, fixed colours do
not follow a style.

### Dark mode

The dark palette uses slate blue surfaces and light blue actions. Reserve amber for warnings and modified cells.

Use the shared `--tonkago-color-*` variables for foregrounds, backgrounds,
borders and states. Pair `primary` with `text-inverse` on solid buttons.
The `dark-theme` mixin in `_variables.scss` supplies the dark palette to
both build entries. `useStudioTheme` reads and changes the choice; the
avatar menu applies it through `useApplyStudioTheme`. Studio applies it at the document root while the user
is signed in. This also covers dialogs rendered outside the workspace.

Studio applies `data-studio-dark` to same-origin pages under `/admin/plugins/`
when a frame loads and when the user switches modes. Bundle frames loading
`/admin/plugin-ui.css` pick up the palette automatically. Reuse Studio classes or tokens in custom
controls. Fixed colors, images and third-party widgets require their own
contrast checks. Test both modes with the same bundle tab open. Keep
website and email preview styles independent of the editor.

## 4. Adding a component

1. Partially create in the appropriate area (`components/<bereich>/_<name>.scss` for specialist areas such as documents/elements/administration, otherwise directly under `components/`), at the top the two `@use` lines with correct depth.
2. Insert `main.scss` in the same area `@use "components/<bereich>/<name>";` (observe cascade order).
3. Selectors are limited to the component; global element styles belong in `_base.scss`. Common building blocks (e.g. `PropertiesTable`) get their own partial in the department folder — never hang styles in foreign partials.

## 5. Rules

- **No attachments** to foreign parts: Styles of a new component get their own file.
- `!important` only for targeted state overrides (e.g. `.grid-row-selected`), otherwise avoid. -IFrame styles (`.tonkago-*` in the layout editor) belong in the partial of the component they inject — they ship with the studio bundle and act in the same-origin preview iframe.
- The editable workstation injects the inline text field rules along with the other iframe editor rules; they take font and color from the customer template. The inline WYSIWYG mode does not change the styling of the actual text and shows its toolbar outside the layout flow. Empty inline editors reserve the requested minimum height (80px in document previews), including after clearing text. A computed font size of zero falls back to 16px in Studio. Set a font size on the template wrapper for delivery as well. Hidden input measurement spans sit outside the viewport to avoid introducing horizontal scrolling.

## Form row spacing

Use `gap` or `row-gap` in Studio stylesheets to separate field rows. The
Studio Vite PostCSS hook sets `--studio-label-bottom` alongside those
declarations. The ordinary label rule in `_forms.scss` inherits the marker
from the layout, keeping a label's internal spacing independent. A plain
nested block restores the default margin. The `.object-field-scope`
fieldset passes spacing through because it uses `display: contents`.
Checkbox rows and switches retain their own styles.

The hook handles stylesheet declarations at build time. For inline styles
or separately compiled extensions, set `--studio-label-bottom: 0px` on
the row container if it supplies its own gap. If a variable can resolve
to zero, reset the marker to `initial` in the corresponding layout rule.
Check `tests/field-spacing-browser.html` through the Studio Vite server
after changing spacing rules.

Object fields show the label on the first line and the control below. The
`.object-fields` rules in `_forms.scss` give every field type the same gap,
including date pickers and composite controls. Render the control as the
last child of `.field`. Checkboxes stay beside their label. Check
`tests/object-field-labels-browser.html` after adding a field type.

## Embedded grids

Element tables use the full toolbar width with square corners and no
gap above the first row. Keep spacing on tiles and pagination separate.
The embedded object toolbar supplies its own top padding. Normal form
tabs keep their panel padding.

## Shared form controls

Use `StudioInput`, `StudioTextarea` and `StudioCheckbox` for native form values and refs. Use `StudioSwitch` for boolean toggles. Pass `disabled` through to controls, including auxiliary actions. Disabled dropdowns omit their named value from form submission.

`StudioField` lays out the label, control, error and hint with one gap. Use `required` on both the field label and the native control where browser validation applies. For inline validation, translate the error, supply a stable `errorId` and link the invalid control with `aria-invalid` and `aria-describedby`. See the tag dialog. Domain validation stays in the host and on the server.

Use `StudioSelect` for string values. Keep the stored key separate from its translated label. Selecting the same key closes the list without firing a change. The host validates required selections. Native selects remain useful for the inline grid editor with its blur and keyboard handling.

Run `tests/form-controls-browser.html` and `tests/field-spacing-browser.html` through Vite to check submission, keyboard selection, errors, disabled actions and spacing.

## Buttons and pagination

`ui/StudioButton` forwards native attributes and refs. It defaults to `type="button"`. Set `type="submit"` explicitly for form submissions. Choose `primary`, `ghost`, `danger`, `danger-solid` or `icon-button` using `variant`. Set `icon` and provide a translated `aria-label` for icon-only actions. Keep permission and validation checks in the host.

Pass the pending state of the specific action as `busy` and optionally supply a translated `busyLabel`. During the request the button is disabled and announces its busy state. Use `disabled` for unrelated locks. Reduced motion suppresses the animated progress icon.

`ui/StudioPager` expects one-based `page`, `pages` and `onPage`. Standard mode accepts custom status text. The `tree` variant hides itself for a single page. The `grid` variant renders into the existing footer alongside optional page-size controls. The caller still owns fetching, filtering and page size. Native bundle modules can use the [same components through `sdk.ui`](sdk-ui.md).

Open `tests/buttons-pager-browser.html` through Vite for the form, busy state and pagination checks.

## Editable field labels

Studio resets the label inside the preview iframe so heading tracking, text transforms and shadows do not cascade into field names. Style the content in your theme and leave the editor labels to Studio.

## Bundle section navigation

Use SectionSubnav for React sections. Server-rendered bundle pages use the same
strip in a slim `page-bar`: a `sr-only` h1 with the name of the bundle, then the
`document-subnav` with `document-subnav-item` links. Mark the active link with
`document-subnav-item-active` and `aria-current="page"`. Actions go into
`page-bar-actions` on the right. The bar has no icon badge, title or version;
System settings lists the bundle versions under System health.

Only the open section shows its name. The others show it below the icon while the
pointer or the keyboard focus is on them (`ui/stripTooltip.ts`), so give every
link an `aria-label` and no `title`. The strip keeps a single row, hides its
scrollbar and supports swipes, trackpads and vertical mouse wheels.

### Section links

Every section has its own URL, for example `/admin/documents/3/versions` or
`/admin/plugin-view/shop/orders`. The first section has no segment.
`workspace/panelRoutes.ts` holds the segments of the editors and `useTabPanel`
connects a section with the tab and the URL. Bundle pages only need normal links:
Studio takes the route and the tab name (h1 and active link) from the page and
keeps all sections of a bundle in one tab.

## Object language selector

Controls share one height, `--tonkago-control-height`. Their padding follows from it (`--tonkago-control-padding`), so do not set a height of your own.

`ActionFooter` keeps everything on one line and measures its width. Below 760px it gets `is-compact`: elements with the class `studio-action-path` disappear and the language button shows the code. Components inside read the state with `useCompactFooter`. Use `PublishActions` for saving and publishing; it moves saving into the menu of the publish button when the footer is compact.

In a footer use `LanguagePicker` with `compact`. Only the multi-select popover footer adds space above its Done button.

The completeness button sits just before the object path, after More when present. Page quality uses the same position in the document editor. Its panel opens above the button in the browser top layer. It shows the saved field counts and progress for each language. Objects without a score omit the button.

### Check editor footers

With Playwright Core and Chromium available, run `node scripts/check-editor-footers.mjs --dist`
after the production build. The test uses the local demo on port 8081, English
contact document 9 and team object 2. Supply TONKAGO_USER and TONKAGO_PASSWORD
through the environment. Omit `--dist` to test the running demo directly.
The test checks status placement and panel bounds at desktop, tablet and phone widths.

## Scrollbars

Studio and bundle pages using `plugin-ui.css` share native scrollbars.
The thumb follows the muted text color in light and dark themes. Fine
pointers get thin bars. Touch devices keep the platform's target size
and native swiping in both directions. Forced colors use system defaults.
The tab strip and section navigation keep their hidden scrollbars.
The page in the document editor uses the same scrollbar with the Studio colors
(`editorScrollbar.ts`). Scroll areas inside the page, the preview and the public
website keep the design of the website.
