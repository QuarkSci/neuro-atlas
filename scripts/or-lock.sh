#!/bin/bash
# One headless browser test at a time on this Mac, across all worktrees (parallel runs starve each other and time out).
#   scripts/or-lock.sh node scripts/shot-or.mjs <out>
L="$(cd "$(git rev-parse --git-common-dir)" && pwd)/or-browser.lock"
until mkdir "$L" 2>/dev/null; do
  p=$(cat "$L/pid" 2>/dev/null)
  if [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null; then rm -rf "$L"; continue; fi
  # A lock without a pid is only normal for an instant; drop it when it is older than a minute.
  if [ -z "$p" ] && [ -n "$(find "$L" -maxdepth 0 -mmin +1 2>/dev/null)" ]; then rm -rf "$L"; continue; fi
  sleep 3
done
echo $$ > "$L/pid"
trap 'rm -rf "$L"' EXIT
trap 'exit 130' INT TERM
"$@"
