# Changes

## Unreleased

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
