# Changes

## v1.0.0-rc.6

- The Studio is a package of its own: `ghcr.io/tonkago/studio`. Each version tag publishes the image and the Go module with the matching texts, so a project can update the Studio without a new Core version.
- The Studio names the lowest Core version it needs (`minCore` in `package.json`). `tonkago version --check` compares it with the installed Core.
