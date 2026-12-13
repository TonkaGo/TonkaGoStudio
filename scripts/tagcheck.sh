#!/usr/bin/env bash
set -e
export PATH="$HOME/.bun/bin:$HOME/.local/go/bin:$HOME/go/bin:$PATH"
cd /var/www/tonkago/studio
bun run typecheck 2>&1 | tail -12
echo TSC_DONE
bun test 2>&1 | tail -4
bun run build 2>&1 | tail -3
