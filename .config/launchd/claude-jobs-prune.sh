#!/usr/bin/env bash
#
# Remove Claude Code job folders that a failed session delete left without a state file.
# Usage: claude-jobs-prune.sh [--apply]

set -euo pipefail
shopt -s nullglob

apply=false
[[ ${1:-} == --apply ]] && apply=true

jobs="$HOME/.claude/jobs"
grace_days=7

log() {
  printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" >&2
}

[[ -d $jobs ]] || exit 0

open=$(/usr/sbin/lsof -u "$(id -un)" -Fn 2>/dev/null || true)
[[ -n $open ]] || {
  log 'stop: lsof gave no data'
  exit 1
}
now=$(date +%s)

for dir in "$jobs"/*/; do
  id=${dir%/}
  id=${id##*/}
  dir="$jobs/$id"
  [[ $id =~ ^[0-9a-f]{8}$ && ! -L $dir && ! -e $dir/state.json ]] || continue

  newest=$(/usr/bin/stat -f %m "$dir" "$dir"/* 2>/dev/null | sort -n | tail -1)
  age=$(((now - newest) / 86400))
  ((age >= grace_days)) || continue

  if grep -qF "n$dir/" <<<"$open"; then
    log "skip $id: a process has files open in it"
    continue
  fi

  size=$(du -sk "$dir" | cut -f1)
  if ! $apply; then
    log "would remove $id: $age days, $((size / 1024)) MiB"
  elif /bin/chmod -RN "$dir" && /bin/chmod -R u+w "$dir" && rm -rf -- "$dir"; then
    log "removed $id: $age days, $((size / 1024)) MiB"
  else
    log "failed $id"
  fi
done
