# Changes

## 2026.12.0

First stable version. TonkaGo leaves the beta.

- Versions now name the year and the month of a release. Core, Studio and all bundles start together with 2026.12.0. The content is the same as in v1.0.0-rc.6.
- Needs Core 2026.12.0.

## v1.0.0-rc.6

- The Studio is a package of its own: `ghcr.io/tonkago/studio`. Each version tag publishes the image and the Go module with the matching texts, so a project can update the Studio without a new Core version.
- The Studio names the lowest Core version it needs (`minCore` in `package.json`). `tonkago version --check` compares it with the installed Core.
