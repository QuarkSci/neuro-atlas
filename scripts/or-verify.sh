#!/bin/bash
# Operating-room checks one after another: lock, GPU, long timeouts, one retry when the browser itself fails.
#   NA_URL=http://localhost:3021/ scripts/or-verify.sh <log-dir> [script ...]      (no script names: the full regression list)
cd "$(dirname "$0")/.." || exit 1
D=${1:?log directory}; shift; mkdir -p "$D"; D=$(cd "$D" && pwd)
export NA_URL=${NA_URL:-http://localhost:3021/} NA_GPU=${NA_GPU-1}
[ $# -eq 0 ] && set -- shot-or shot-head shot-layers shot-real shot-exposure audit-exposure shot-craniotomy shot-face shot-hands3d shot-tools shot-evd shot-evd-ui shot-drill shot-drill-ui shot-dbs shot-dbs-ui shot-skill audit-prep audit-skin audit-skin-turn audit-turn shot-vessels audit-materials audit-revisit audit-wet audit-pick audit-lesions
bad=0
for n in "$@"; do
  a=("$D/$n"); f=$n
  case $n in audit-skin-turn) f=audit-skin; a+=(--turn 45) ;; shot-hands3d) a+=(--no-shots) ;; audit-exposure) a=(--out "$D/$n.json") ;; audit-wet | audit-pick | audit-lesions) a=() ;; esac
  for try in 1 2; do
    scripts/or-lock.sh node --import ./scripts/or-preload.mjs "scripts/$f.mjs" "${a[@]}" > "$D/$n.log" 2>&1
    code=$?
    [ $code -eq 0 ] && break
    grep -qE 'timed out|[Tt]imeout|Target closed|Session closed|detached' "$D/$n.log" || break
  done
  [ $code -eq 0 ] || bad=$((bad + 1))
  echo "$n exit=$code try=$try ok=$(grep -c '✓' "$D/$n.log") fail=$(grep -c '✗' "$D/$n.log")"
done
grep -n '✗\|Error:' "$D"/*.log | cut -c1-300
echo "failed scripts: $bad"
exit $((bad > 0))
