#!/usr/bin/env bash
set -e
cd /var/www/tonkago/studio
git checkout -- src/studio/i18n/catalog.ts 2>/dev/null || true
git add -A
git commit -m "Rebuild tag views like ReferenceCMS (configurator + assignment)" -m "Settings tag configurator: tree rooted at All Tags with search, create child/edit/delete (inline), context menu. Element tags: two-pane assignment view - checkbox tree left, assigned table (Path | Remove) right, 'Apply tags to children' via POST /elements/{kind}/{id}/tags-children. 13 new keys in five languages."
git push 2>&1 | tail -2
cd /var/www/tonkago
git add internal/store/elements.go internal/service/elements.go internal/admin/elements_api.go translations/studio-en.csv translations/studio-de.csv translations/studio-fr.csv translations/studio-it.csv translations/studio-es.csv studio
git commit -m "ReferenceCMS tag configurator + assignment view" -m "AssignTagsToChildren (subtree propagation, store BFS over ListChildren, rights via requireRight) + POST /elements/{kind}/{id}/tags-children route. Studio rebuilt to the two ReferenceCMS screenshots; 13 keys x5 languages (1249/lang, 6250 installed)." -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
git push 2>&1 | tail -2
