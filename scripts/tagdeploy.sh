#!/usr/bin/env bash
set -e
export PATH="$HOME/.local/go/bin:$HOME/go/bin:$PATH"
cd /var/www/skeleton
go build -trimpath -ldflags="-s -w" -o /var/www/tonkago/bin/tonkago ./cmd/tonkago && echo BUILD_OK
cd /var/www/tonkago
docker compose -f docker-compose.yml -f docker-compose.local-build.yml --env-file .env.local up -d --force-recreate tonkago 2>&1 | tail -2
sleep 6
curl -s -o /dev/null -w "healthz %{http_code}\n" http://localhost:8080/healthz
curl -s -o /dev/null -w "admin %{http_code}\n" http://localhost:8080/admin
docker exec tonkago-tonkago-1 /app/tonkago translations install --overwrite 2>&1 | tail -2
cd /var/www/tonkago/studio
git checkout -- src/studio/i18n/catalog.ts 2>/dev/null || true
git add -A
git commit -m "Align tag views exactly with ReferenceCMS screenshots" -m "Global components: ui/TagTree (configurator tree, optional search), ui/TagTreePicker (checkbox assignment tree with own search), ui/AssignedTagsTable (Path | Remove), tagPath helper. Configurator: plain tree without box/edge, search top-right, rename/create via shared Modal (Name *), delete via uiConfirm ('Diesen Tag löschen'), context menu Neuer Tag/Umbenennen/Löschen. Assignment: full-height two-pane with splitter border, centered action, grid table. 5 new keys x5 languages." -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
git push 2>&1 | tail -1
cd /var/www/tonkago
git add translations studio
git commit -m "ReferenceCMS-exact tag layout (global components)" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
git push 2>&1 | tail -1
