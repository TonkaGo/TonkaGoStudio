#!/usr/bin/env bash
set -e
STUDIO=/var/www/tonkago/studio
CORE=/var/www/tonkago

echo "=== Studio: remove inventory script, ensure clean ==="
cd "$STUDIO"
rm -f scripts/zz-inventory.py
git checkout -- src/studio/i18n/catalog.ts 2>/dev/null || true
if [ -n "$(git status --porcelain)" ]; then
  git add -A
  git commit -m "Remove temp inventory script" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>" | head -1
fi
git push 2>&1 | tail -1
git status --short --branch | head -3

echo "=== Core: THREAT-MODEL.md + studio bump ==="
cd "$CORE"
rm -f .git/index.lock
git add THREAT-MODEL.md
git commit -m "Add THREAT-MODEL.md (system/principals/threats)" -m "Threat model document from parallel security work, now stored in the core repo." -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>" | head -1
git add studio
git commit -m "Studio bump: temp script cleanup" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>" | head -1
git push 2>&1 | tail -1
git status --short --branch | head -5
git log --oneline -3
