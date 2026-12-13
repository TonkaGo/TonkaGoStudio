#!/usr/bin/env bash
set -e
cd /var/www/tonkago/studio
rm -f scripts/tagcheck2.sh
git checkout -- src/studio/i18n/catalog.ts 2>/dev/null || true
git add -A
git commit -m "Put tag configurator title, new and search on one line" -m "Configurator header now sits on one line (title + Neu left, search right, wraps below on narrow widths) and the tree starts with consistent panel padding - matching the other settings tabs. Removed the superseded legacy tag CSS block." -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
git push 2>&1 | tail -1
cd /var/www/tonkago
git add studio
git commit -m "Studio bump: tag configurator header line" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
git push 2>&1 | tail -1
