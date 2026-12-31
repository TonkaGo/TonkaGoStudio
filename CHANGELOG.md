# Changes

## 2026.12.6-beta

- The menu of a tab has icons and starts with **Close tab**, followed by **Pin tab**.
- A menu opened with the mouse selects no entry and shows no frame. Opened by keyboard, the first entry is selected as before.
- Menus without icons have no empty space in front. The icons use the colour of the text, so they are easy to see in dark mode too, and entries that had none got one. A bundle can name its own with `icon`.
- **Messages of the bundles** such as "The form is published" appear as the popup at the bottom right, like those of the Studio. They disappear by themselves and can be closed. Warnings and errors stay twice as long.
- Hints that stay visible, for example of an edit lock or the maintenance mode, no longer stick to the edge. Loading errors of the page editor are popups too.

## 2026.12.5

- **Unpublish** is in the context menu of an object, in the navigation and in the object list, like for pages. Changes saved since the last publication stay as a draft, and an open editor follows.
- A template can place **one fixed brick** with `AreaBrick`. Its content and settings are edited in the page as usual; there is no button to add, move, copy or remove it. Needs Core 2026.12.7.
- The **system state** on the dashboard says whether all cron jobs run. It names jobs that failed or are overdue.
- Open folders in the navigation of objects and files refresh after every change, for example the green dot of a published object. Before, only the top level did.
- The Studio is called **TonkaGoStudio** everywhere, without a space or a hyphen, like the bundles.

## 2026.12.4

- The version history of a file marks uploaded **originals** with a lock: the first upload and every new version uploaded later. Restore one like any other version; deleting it needs an extra confirmation. Needs Core 2026.12.6.
- The explanations in the cards of a role have the same margin as the checkboxes.
- The cards of a select option list have a margin again, and a wide card keeps its distance to the cards above it.
- **Quantity values** can be created again: a new unit is saved once its ID and its abbreviation are filled in. Before, the ID alone was sent, refused and lost.
- **Predefined properties** use the same table as the website settings, with search, a **New** button and the new row on top. The name suggests the key.
- **Translation status**: a missing translation can be linked right in the list. Drag the page from the tree or select it; existing links can be removed. A page in the wrong language is refused with an explanation.
- Thumbnails: title and buttons of a transformation no longer cover its fields.
- The button for a new entry sits at the same place on every list page: at the right end of the page head. This applies to properties, website settings, redirects, routes, quantity values and tags.
- Image and video thumbnails share one layout: the same boxes, tabs and variant menu. Transformations are added with tiles like bricks.
- Video thumbnails: a variant added to an output with automatic height gets a height and can be saved; variants can be sorted.
- Image and video thumbnails: fields of a row share one line and height, checkboxes stand below them with the text beside the box.
- Buttons, inputs and selects have **one height** everywhere, also in bundle pages.
- The **action footer** stays on one line. With little room, for example next to a wide element tree, the path is hidden and saving a draft moves into the menu of the publish button. The language is a small button; its list has a search from ten languages on.
- Page heads stay on one line down to tablet width. Translations have a **New key** button like every other list page, and their filters sit in the row below the head.
- On narrow windows the right sidebar starts closed. Wide property tables scroll inside their panel.
- `/admin/select-options/new` and `/admin/fieldcollections/new` open the form for a new entry.
- **File field**: drop a file or select it. Name and size are shown, a wrong type or a file that is too large is refused at once with an explanation. Used by the import of the data model and available to bundles as `data-studio-file`.
- Bundle pages show their selects as the select of the Studio with `data-studio-select`.
- Dialogs of bundles keep their buttons in view while a long form scrolls, and the close button stands at the right.
- **Version history**: every version is a card with a hover, the whole card opens it, and the dots stand exactly on the line. Next to open sidebars the preview moves below the list instead of disappearing. Changed values are readable.
- Tag cards stand below each other when there is little room.
- Saving is the highlighted last button everywhere, also for classes, field collections, languages and users.
- Many open Studio windows no longer block each other over plain HTTP. Windows in the background release their connection for live updates and catch up when you return.
- Document settings: the **controller** stands above the template, because it decides on the view. The list shows only controllers that can be selected, each with its template.
- **Tabs**: when tabs are out of view, an arrow at the right lists them. Up to four tabs can be pinned with a right click; they stay in front while the others scroll, and closing several tabs at once leaves them open. In the background a pinned tab shows only its icon, or its name as well if two pinned tabs share an icon. A click on the pin releases a tab. Pinned tabs are remembered with Core 2026.12.6.
- Eleven hints lose their stray quotation marks and two are no longer cut off at a semicolon.
- The right sidebar of documents starts with the **content settings**. The arrow at the bottom only opens and closes the sidebar, the same for documents and assets.

## 2026.12.3

- **System health** moved from the settings to the dashboard. For administrators it shows the installed versions of the core, the Studio and all bundles and whether each one is current. The versions of core and Studio need Core 2026.12.5.
- An image text without a language, for example from an import, is shown for all languages. Before, the metadata listed its letters as languages 0, 1, 2 and so on, and saving stored them that way.

## 2026.12.2

- The tabs of documents, assets and objects always show the key of the element. Before, some showed only the ID, for example after a click on a link or a search result. The ID and the path appear when you point at the tab.

## 2026.12.1

- When a newer version of the core, the Studio or a bundle is available, administrators see it on the dashboard and as a symbol in the left bar. Security updates are marked. Without an update nothing is shown. Needs Core 2026.12.3, an older one shows no hint.
- The storage figures of the dashboard contain the size and the number of the backups, when the update script of the project reports them.

## 2026.12.0

First stable version. TonkaGo leaves the beta.

- Versions now name the year and the month of a release. Core, Studio and all bundles start together with 2026.12.0. The content is the same as in v1.0.0-rc.6.
- Needs Core 2026.12.0.

## v1.0.0-rc.6

- The Studio is a package of its own: `ghcr.io/tonkago/studio`. Each version tag publishes the image and the Go module with the matching texts, so a project can update the Studio without a new Core version.
- The Studio names the lowest Core version it needs (`minCore` in `package.json`). `tonkago version --check` compares it with the installed Core.
