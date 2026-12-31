# Shared Studio UI for native bundles

A trusted native module can use the same controls as Studio editors. The public entry point is the object passed to `init(sdk)`. Use `sdk.h` to create elements and `sdk.useState` inside function components. The Studio tab host renders the result. No extra React installation or Core change is required on a host with UI v1.

## Compatibility

`sdk.version` stays at 1. Check `sdk.ui?.version === 1` before registering a UI v1 view. Keep the manifest navigation as a fallback on older hosts. Register `replacesPlugin` only when the new view is available. Existing `sdk.SectionSubnav` and all registration calls stay available. New entries may be added within UI v1. A breaking contract change requires a new UI version. Check individual entries when supporting older releases of the same version.

The [reading list module](../examples/readinglist/studio-module.js) uses document references, search, a paged table, row actions, a context menu and a preview dialog. It keeps the list in memory. Closing the tab discards it. The example is for developers and does not register a demo tab in production.

## Component reference

Access every entry below through `sdk.ui`. These are the same implementations Studio uses. Pass components to `sdk.h` and call the four dialog functions directly.

| Entry | Usage |
| --- | --- |
| `StudioField` | Wrap a control with `label`, optional `hint`, `required`, `error` and `errorId`. Link errors via `aria-describedby`. |
| `StudioInput`, `StudioTextarea`, `StudioCheckbox` | Native attributes and refs. Read `event.target.value` or `event.target.checked`. |
| `StudioSearchInput` | Controlled `value` and `onChange`. Provide translated `aria-label` and `clearLabel`. |
| `StudioSwitch` | `checked`, `ariaLabel` and `onChange(boolean)`. |
| `StudioSelect` | String `value`, `options` with `value` and `label`, `onChange(value)`, optional `searchable`. |
| `StudioButton`, `Icon` | Use `icon`, `variant`, `busy` and `busyLabel` on actions. Use `name` for standalone icons. Label icon-only buttons. |
| `DataGrid` | Supply `rows`, `columns`, `rowKey` and `ariaLabel`. Use a bundle-specific `storageKey` for widths. `clientPage` slices sorted local rows. Omit it for server paging. |
| `StudioPager` | One-based `page`, total `pages` and `onPage(number)`. The view owns its query and data. |
| `SectionSubnav` | Same component as `sdk.SectionSubnav`. Provide `items`, `activeKey`, `onSelect`, `ariaLabel` and `controlsId`. |
| `Modal` | Mount while open. Supply `title`, `onClose` and optionally `footer`. `keepSidebar` allows tree drops. |
| `ContextMenu` | Provide viewport `x` and `y`, `items` and `onClose`. Items use `label`, `icon`, `action` and optional `disabled` or `children`. |
| `FooterMoreMenu` | Provide `label` and `items` with `label`, `onClick` and optional `icon` or `disabled`. |
| `ElementSelector` | Use `open`, `kinds`, `onClose` and `onPick(kind, id, path)`. Restrict choices with `filters`. |
| `ReferenceInput` | Supply `references` as an array of `{ type, id }` and `onReferencesChange`. Use `fixedKind` or `allowedKinds`, `multiple` and `maxItems`. Dropping an element creates a reference. |
| `TokenListField` | Ordered entries with `key` and `label`. Implement `onRemove(index)` and `onReorder(from, to)`. Dragging and arrow buttons share the same callback. |
| `uiAlert`, `uiConfirm`, `uiConfirmDelete`, `uiPrompt` | Await a message, boolean decision or prompt value. Cancelled prompts return `null`. Delete confirmation never deletes data itself. |

## Connect an existing Go bundle

1. Serve `studio-module.js` from the bundle's authenticated admin handler and declare `BundleManifest.StudioModule = "/studio-module.js"`. Keep the bundle's own manifest key consistent with the registered tab and translations. See [Core bundle integration](https://github.com/TonkaGo/TonkaGoCore/blob/main/docs/bundles.md#native-studio-modules-studio-sdk).
2. Keep the [label file](../examples/readinglist/labels.json) in the bundle. The example uses the key `readinglist`. Decode the file into the existing `tonkago.LabelProvider` contract. For example, with `_ "embed"` and `"encoding/json"` imported in the bundle package:

```go
//go:embed labels.json
var labelJSON []byte

func (*readingListBundle) Labels() map[string]map[string]string {
    var labels map[string]map[string]string
    if err := json.Unmarshal(labelJSON, &labels); err != nil {
        panic(err)
    }
    return labels
}
```

3. Run `tonkago translations install` after installing or updating the bundle to add missing entries and preserve edits. Use `sdk.t("bundle.readinglist.Document {id}", { id: 42 })` for dynamic labels.
4. Run the Studio Vite server and open `/admin/tests/sdk-ui-browser.html` for an isolated check with simulated document responses. Run `bun test tests/studioUi.test.ts` for component identity, loader and fallback checks.

## Trust and permissions

Native modules execute in the Studio origin. Install only trusted code. The frozen catalog prevents accidental entry replacement and provides no isolation. An iframe uses its existing bridge and separate document. Keep authentication, CSRF checks, permissions, workspace and site validation in the server handler. Validate referenced IDs and allowed kinds on every save. A visible control, client-side filter or `sdk.session()` value cannot grant access.

## Controls in bundle pages

For server-rendered pages in an iframe, include the stylesheet and the module once per page. Use the native SDK above for React tabs. Both entry points use the same Studio components.

```html
<link rel="stylesheet" href="/admin/plugin-ui.css">
<script type="module" src="/admin/plugin-ui/controls-v1.js"></script>
<body class="plugin-page">
  <form method="get">
    <label>Site
      <select name="site" data-studio-filter="Site">
        <option value="">All accessible sites</option>
      </select>
    </label>
    <button type="submit" data-studio-submit>Apply</button>
  </form>
  <table data-studio-grid aria-label="Results">
    <thead><tr><th>Title</th><th data-actions>Actions</th></tr></thead>
    <tbody></tbody>
  </table>
</body>
```

Supply localized labels from the bundle catalog. Keep the original markup functional so pages work on older installations. The module runs after parsing, reads only marked controls and makes no API calls.

| Attribute | Contract |
| --- | --- |
| `data-studio-grid` | One header row and a rectangular body. Replace or append complete rows inside the existing `tbody`. Keep the header stable. Rich content moves into the grid with its event listeners. Bind actions directly to buttons or delegate above the table. Mark action headers with `data-actions`. Empty and spanning rows retain their HTML presentation. |
| `data-studio-list` | Mark a persistent container when the entire table is replaced. The first direct child table is enhanced. Use one grid marker per list. |
| `data-studio-file` | A single file input. Shows a field to drop or select a file, with name and size. `accept` and `data-max-bytes` are checked before the bundle gets the file. The original keeps the file and fires `input` and `change`. This check only helps the user: check type and size again on the server. Needs Studio 2026.12.4. |
| `data-studio-select` | A single select, also in forms, dialogs and rows added later. The label of the field names it; a value of the attribute overrides that. The original keeps the value, options, `required`, `disabled` and listeners. Assigning `value` in a script, `focus()` and a form reset work as before. A missing required choice shows the message below the field. Needs Studio 2026.12.4, older versions show the native select. |
| `data-studio-filter` | Accessible label on a single, optional select. Option loads and disabled states are observed. Listen for `input` or `change` on the original select, both fire as in a native one. Dispatch `change` after assigning a new value programmatically. |
| `data-studio-language` | Accessible label on a single select with language codes as values and names as labels. Shows the language switcher of the object editor. `data-search` and `data-empty` hold the localized search hint and the text without a match. Events as for `data-studio-filter`. |
| `data-studio-reference="document"` | Text input that holds the ID of one element. Also takes `asset` and `object`. Shows the reference field of the object editor: drop an element from the tree or select it in the Studio dialog. `data-types` limits the types of this kind, for example `email` for documents or `folder` for objects. A `placeholder` with an ID shows the element that applies while the input is empty. Listen for `input`. Dispatch `change` after assigning a value or placeholder. A value that is no ID stays editable as text. With `data-path` the input holds the path instead of the ID. The path can be typed too, for example of a folder that does not exist yet. Do not put the input inside a `label`. |
| `data-studio-search` | Localized clear label on a plain search input. Listen for `input` on the source. Use for client-side filtering without validation. |
| `data-studio-submit` | Simple text submit button with no independent behavior, name, ID or dynamic state. The replacement uses its class and text. Handle submission on the form. |

Sorting applies to the supplied rows. Widths last for the current view only. Keep server-side paging, expandable detail views and editable multi-row forms in their own components. Authorize every read and write on the server for the active site and user. The controls do not provide access to the parent window or grant permissions.

After `bun run build`, run `CHROMIUM=/path/to/chromium bun scripts/check-plugin-ui.mjs` with `playwright-core` available to the script. The smoke test uses local fixtures and intercepts requests.
