#!/bin/sh
#
# Link the auto memory folder of each project to a private Git store and sync it in
# the background. SessionStart and SessionEnd hooks run start and end (Claude Code,
# and Pi through its memory extension).
#
# Usage: sync.sh start|end|sync|status [dir]|path [dir]|link [dir]
#
# The store is $AGENTS_MEMORY_DIR, else ~/.agents/memory. With no store, nothing
# runs. A store in a work tree that does not ignore it is refused. The file .host in
# a project folder holds its Git host, and a clone from another host gets no memory,
# because the key has only the owner and the name. status changes
# nothing, and exits 1 when the project does not sync, no sync succeeded yet, or a
# conflict, a held note, or an unpushed commit is recorded.

set -u

SYNC_TIMEOUT=30
LOCK_WAIT=30
LOCK_STALE=600
SYNC_EVERY=600
UNPUSHED_DAYS=7
REVIEW_TOKENS=500
REVIEW_DAYS=30
REVIEW_NOTES=5
LOG_LIMIT=65536

case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY GIT_NAMESPACE

store="${AGENTS_MEMORY_DIR:-$HOME/.agents/memory}"
case "$store" in
  /*) ;;
  *) store="$PWD/$store" ;;
esac
store="${store%/}"
git_dir="$store/.git"
status_file="$git_dir/memory-sync"
log_file="$git_dir/memory-sync.log"
lock_dir="$git_dir/memory-sync.lock"
claude="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
nl='
'
upper='ABCDEFGHIJKLMNOPQRSTUVWXYZ'
lower='abcdefghijklmnopqrstuvwxyz'
digits='0123456789'
verbose=0

say() {
  [ "$verbose" = 1 ] && printf '%s\n' "$*"
  return 0
}

warn() {
  printf 'agent-memory: %s\n' "$*" >&2
}

log() {
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >>"$log_file" 2>/dev/null
}

sgit() {
  GIT_CEILING_DIRECTORIES="${store%/*}" git -C "$store" -c core.quotePath=false "$@"
}

hook_cwd() {
  cwd=""
  if [ ! -t 0 ] && command -v jq >/dev/null 2>&1; then
    cwd="$(jq -r '.cwd // "" | tostring' 2>/dev/null)"
  fi
  [ -n "$cwd" ] || cwd="$PWD"
}

repo_host() {
  case "$url" in
    *[?\#\\]*) return 1 ;;
  esac
  ssh_url=0
  case "$url" in
    *://*)
      host="${url#*://}"
      host="${host%%/*}"
      case "$url" in ssh://* | git+ssh://*) ssh_url=1 ;; esac
      ;;
    *)
      host="${url%%/*}"
      case "$host" in
        *:*) host="${host%%:*}" ssh_url=1 ;;
        *) host="" ;;
      esac
      ;;
  esac
  host="${host##*@}"
  host="$(printf '%s' "${host%%:*}" | tr "$upper" "$lower")"
  [ -n "$host" ] || host="file"
  case "$host" in
    -* | *[!"$lower$digits"._-]*) return 1 ;;
  esac
  [ "$ssh_url" = 1 ] || return 0
  real_host="$(ssh -G "$host" 2>/dev/null | awk '$1 == "hostname" { print tolower($2); exit }')"
  [ -z "$real_host" ] || host="$real_host"
}

record_host() {
  [ -n "$url" ] && [ -f "$dest/MEMORY.md" ] && [ ! -e "$dest/.host" ] || return 0
  printf '%s\n' "$host" >"$dest/.host"
}

project() {
  why=""
  foreign=0
  mem=""
  if info="$(git -C "$1" rev-parse --path-format=absolute --git-common-dir --show-toplevel 2>/dev/null)"; then
    common="${info%%"$nl"*}"
    case "$common" in
      */.git) root="${common%/.git}" ;;
      *) root="${info#*"$nl"}" ;;
    esac
    url="$(git -C "$1" remote get-url origin 2>/dev/null)" || url=""
  else
    root="$(cd -P -- "$1" 2>/dev/null && pwd -P)" || {
      why="$1 is not a folder"
      return 1
    }
    url=""
  fi
  home="$(cd -P -- "$HOME" 2>/dev/null && pwd -P)" || home="$HOME"
  case "$root" in
    "$home") relative="" ;;
    "$home"/*) relative="${root#"$home"/}" ;;
    *)
      why="$root is not inside $HOME"
      return 1
      ;;
  esac
  case "/$relative" in
    */.*)
      why="$root is under a hidden folder"
      return 1
      ;;
  esac
  slug="$(printf '%s' "$root" | sed "s/[^$upper$lower$digits]/-/g")"
  mem="$claude/projects/$slug/memory"
  if [ -n "$url" ]; then
    url="${url%/}"
    url="${url%.git}"
    case "$url" in
      *://*)
        key="${url#*://}"
        key="${key#*/}"
        ;;
      *)
        case "${url%%/*}" in
          *:*) key="${url#*:}" ;;
          *) key="$url" ;;
        esac
        ;;
    esac
    while :; do
      case "$key" in
        /*) key="${key#/}" ;;
        *) break ;;
      esac
    done
    case "$key" in
      *[$upper]*) key="$(printf '%s' "$key" | tr "$upper" "$lower")" ;;
    esac
  else
    [ -n "$relative" ] || {
      why="$HOME has no origin remote"
      return 1
    }
    key="local/$(printf '%s' "$relative" | LC_ALL=C awk '{ s = tolower($0); gsub(/[^a-z0-9._\/-]/, "", s); printf "%s", s }')"
  fi
  case "/$key/" in
    *//* | */./* | */../* | */.git/* | *[!"$lower$digits"._/-]*)
      why="the key $key of $root is not valid"
      return 1
      ;;
  esac
  case "$key" in
    */*) ;;
    *)
      why="the key $key of $root has no owner"
      return 1
      ;;
  esac
  dest="$store/$key"
  [ -n "$url" ] || return 0
  case "$key" in
    local/*)
      why="the owner local is reserved for projects with no remote"
      return 1
      ;;
  esac
  repo_host || {
    why="the host of $url is not valid"
    return 1
  }
  [ -f "$dest/.host" ] || return 0
  known=""
  read -r known <"$dest/.host" || :
  [ "$known" = "$host" ] && return 0
  foreign=1
  why="the memory of $key belongs to $known, and this clone comes from $host. If it is the same project, delete $dest/.host"
  return 1
}

safe() {
  real="$(cd -P -- "$store" 2>/dev/null && pwd -P)" || return 1
  top="$(git -C "${real%/*}/" rev-parse --show-toplevel 2>/dev/null)" || return 0
  git -C "$top" -c core.fsmonitor=false check-ignore -q -- "$real/x" 2>/dev/null && return 0
  warn "refused: $store is inside the Git work tree $top, which does not ignore it."
  return 1
}

free_name() {
  case "$1" in
    *.md) base="${1%.md}" ext=.md ;;
    *) base="$1" ext="" ;;
  esac
  candidate="$base.local$ext"
  n=2
  while [ -e "$dest/$candidate" ] || [ -L "$dest/$candidate" ]; do
    candidate="$base.local-$n$ext"
    n=$((n + 1))
  done
  printf '%s' "$candidate"
}

migrate() {
  moved=0
  saved=0
  renames=""
  for item in "$mem"/* "$mem"/.[!.]* "$mem"/..?*; do
    [ -e "$item" ] || [ -L "$item" ] || continue
    name="${item##*/}"
    [ "$name" = MEMORY.md ] && continue
    if [ ! -e "$dest/$name" ] && [ ! -L "$dest/$name" ]; then
      mv -- "$item" "$dest/$name" || return 1
      moved=$((moved + 1))
    elif [ -f "$item" ] && cmp -s -- "$item" "$dest/$name"; then
      rm -f -- "$item" || return 1
    else
      local_name="$(free_name "$name")"
      mv -- "$item" "$dest/$local_name" || return 1
      saved=$((saved + 1))
      renames="$renames$name/$local_name$nl"
    fi
  done
  [ -f "$mem/MEMORY.md" ] || return 0
  index="$dest/MEMORY.md"
  merged=1
  if [ ! -e "$index" ]; then
    index=/dev/null
    merged=0
  elif [ -s "$index" ] && [ -n "$(tail -c 1 "$index")" ]; then
    printf '\n' >>"$index" || return 1
  fi
  merge="$git_dir/memory-merge.tmp"
  RENAMES="$renames" awk -v merged="$merged" '
    BEGIN {
      n = split(ENVIRON["RENAMES"], pairs, "\n")
      for (i = 1; i <= n; i++) if (pairs[i] != "") {
        cut = index(pairs[i], "/")
        from[i] = "](" substr(pairs[i], 1, cut - 1) ")"
        to[i] = "](" substr(pairs[i], cut + 1) ")"
      }
    }
    FILENAME == ARGV[1] { have[$0] = 1; next }
    {
      line = $0
      for (i in from) {
        at = index(line, from[i])
        if (at) line = substr(line, 1, at - 1) to[i] substr(line, at + length(from[i]))
      }
      if (merged && (line ~ /^[ \t]*$/ || line in have)) next
      have[line] = 1
      print line
    }' "$index" "$mem/MEMORY.md" >"$merge" || return 1
  cat "$merge" >>"$dest/MEMORY.md" || return 1
  rm -f -- "$merge" "$mem/MEMORY.md"
}

empty() {
  for item in "$1"/* "$1"/.[!.]* "$1"/..?*; do
    if [ -e "$item" ] || [ -L "$item" ]; then
      return 1
    fi
  done
  return 0
}

rekey() {
  known=""
  [ -f "$target/.host" ] && { read -r known <"$target/.host" || :; }
  if [ -n "$known" ] && { [ -z "$url" ] || [ "$known" != "$host" ]; }; then
    say "Left $target as it is, because it belongs to a project from $known."
    rm -f -- "$mem"
    return
  fi
  rm -f -- "$target/.host"
  if [ -d "$target" ] && empty "$dest"; then
    mkdir -p "${dest%/*}" && { [ ! -d "$dest" ] || rmdir "$dest"; } && mv -- "$target" "$dest" || {
      warn "stopped: cannot move $target to $dest."
      return 1
    }
    say "Moved $target to $dest."
  elif [ -d "$target" ]; then
    if ! mkdir -p "$dest" || ! migrate; then
      warn "stopped: cannot move all files of $target to $dest."
      return 1
    fi
    if ! rmdir "$target" 2>/dev/null; then
      warn "stopped: $target is not empty after the move."
      return 1
    fi
    say "Moved the files of $target to $dest."
  fi
  rm -f -- "$mem"
}

link() {
  if [ -L "$mem" ]; then
    target="$(readlink "$mem")"
    if [ "$target" = "$dest" ]; then
      [ -d "$dest" ] || mkdir -p "$dest"
      say "Already linked: $mem -> $dest"
      return 0
    fi
    case "$target" in
      "$store"/*) rekey || return 1 ;;
      *)
        warn "left as is: $mem links to $target, not to $dest."
        return 1
        ;;
    esac
  elif [ -e "$mem" ] && [ ! -d "$mem" ]; then
    warn "left as is: $mem is not a folder."
    return 1
  fi
  mkdir -p "$dest" "${mem%/*}" || return 1
  if [ -d "$mem" ]; then
    if ! migrate; then
      warn "stopped: cannot move all files of $mem to $dest."
      return 1
    fi
    if ! rmdir "$mem" 2>/dev/null; then
      warn "stopped: $mem is not empty after the move."
      return 1
    fi
    [ "$moved" -gt 0 ] && say "Moved $moved files from $mem to $dest."
    [ "$saved" -gt 0 ] && say "Saved $saved local files with a name clash as *.local.md."
  fi
  ln -sn "$dest" "$mem" || return 1
  say "Linked $mem -> $dest"
}

read_status() {
  synced=""
  conflict=""
  unpushed=""
  held=""
  [ -f "$status_file" ] || return 0
  while read -r field value; do
    case "$field" in
      synced) synced="$value" ;;
      conflict) conflict="$value" ;;
      unpushed) unpushed="$value" ;;
      held) held="$value" ;;
    esac
  done <"$status_file"
}

write_status() {
  printf 'synced %s\nconflict %s\nunpushed %s\nheld %s\n' "$synced" "$conflict" "$unpushed" "$held" \
    >"$status_file.tmp" &&
    mv -f "$status_file.tmp" "$status_file"
}

review_due() {
  if [ -f "$dest/MEMORY.md" ]; then
    chars="$(wc -m <"$dest/MEMORY.md")"
    [ "$((chars))" -gt $((REVIEW_TOKENS * 4 + 2)) ] && return 0
  fi
  reviewed=""
  [ -f "$dest/.reviewed" ] && { read -r reviewed <"$dest/.reviewed" || :; }
  case "$reviewed" in
    [12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]*)
      year="${reviewed%%-*}"
      month="${reviewed#*-}"
      day="${month#*-}"
      month="${month%%-*}"
      month="${month#0}"
      day="${day%"${day#??}"}"
      day="${day#0}"
      [ "$month" -le 2 ] && year=$((year - 1))
      era=$((year / 400))
      shift_month=$(((month + 9) % 12))
      since=$((era * 146097 + (year - era * 400) * 365 + (year - era * 400) / 4 - (year - era * 400) / 100 + (153 * shift_month + 2) / 5 + day - 1 - 719468))
      [ "$(($(date +%s) / 86400 - since))" -gt "$REVIEW_DAYS" ] || return 1
      changed="$(sgit log --format=%x40 --name-only -- "$key" 2>/dev/null | awk -v reviewed="$key/.reviewed" '
        function flush(  i) {
          if (hit) { stop = 1; return }
          for (i = 1; i <= count; i++) if (!(names[i] in seen)) { seen[names[i]] = 1; n++ }
          count = 0
        }
        $0 == "@" { flush(); if (stop) exit; next }
        $0 == reviewed { hit = 1; next }
        /\.md$/ && $0 !~ /(^|\/)MEMORY\.md$/ { names[++count] = $0 }
        END { if (!stop) flush(); print n + 0 }')"
      ;;
    *)
      changed=0
      for note in "$dest"/*.md; do
        case "$note" in
          */MEMORY.md) ;;
          *) [ -f "$note" ] && changed=$((changed + 1)) ;;
        esac
      done
      ;;
  esac
  [ "${changed:-0}" -ge "$REVIEW_NOTES" ]
}

notice() {
  read_status
  stale_after=$((UNPUSHED_DAYS * 86400))
  message=""
  if [ "$conflict" = 1 ]; then
    message="The memory sync stopped on a conflict. Run git pull --rebase in $store, then resolve it."
  elif [ "$held" = scan ]; then
    message="The memory sync stopped because the secret scan failed. Check that betterleaks and jq are installed."
  elif [ -n "$held" ]; then
    message="The memory sync found possible secrets and held back $held files. Run git status inside $store to see them."
  elif [ -n "$unpushed" ] && [ "$(($(date +%s) - unpushed))" -gt "$stale_after" ]; then
    message="The memory in $store has commits older than $UNPUSHED_DAYS days that are not pushed."
  elif review_due; then
    message="The memory of $key is due for a review. Run ${MEMORY_REVIEW_COMMAND:-/agent-memory} to update its notes."
  fi
  [ -n "$message" ] || return 0
  command -v jq >/dev/null 2>&1 && jq -nc --arg m "$message" '{systemMessage: $m}'
}

show_status() {
  code=0
  echo "store: $store"
  sgit remote get-url origin >/dev/null 2>&1 || {
    echo 'remote: none'
    code=1
  }
  if ! project "$1"; then
    echo "project: not synced, $why"
    code=1
  elif [ -d "$dest" ] && [ "$(readlink "$mem" 2>/dev/null)" = "$dest" ]; then
    echo "project: linked to $dest"
  else
    echo "project: not linked to $dest"
    code=1
  fi
  read_status
  now="$(date +%s)"
  if [ -n "$synced" ]; then
    echo "synced: $(((now - synced) / 60)) minutes ago"
  else
    echo 'synced: never'
    code=1
  fi
  if [ "$conflict" = 1 ]; then
    echo "conflict: run git pull --rebase in $store"
    code=1
  fi
  if [ -n "$held" ]; then
    echo "held: $held"
    code=1
  fi
  if [ -n "$unpushed" ]; then
    echo "unpushed: since $(((now - unpushed) / 86400)) days"
    code=1
  fi
  return "$code"
}

lock() {
  waited=0
  until mkdir "$lock_dir" 2>/dev/null; do
    mtime="$(stat -c %Y "$lock_dir" 2>/dev/null || stat -f %m "$lock_dir" 2>/dev/null)"
    case "$mtime" in
      '' | *[!"$digits"]*) ;;
      *)
        [ "$(($(date +%s) - mtime))" -gt "$LOCK_STALE" ] && rmdir "$lock_dir" 2>/dev/null &&
          continue
        ;;
    esac
    waited=$((waited + 1))
    [ "$waited" -gt "$LOCK_WAIT" ] && return 1
    sleep 1
  done
  trap 'rmdir "$lock_dir" 2>/dev/null' EXIT
  trap 'exit 1' HUP INT TERM
}

net() {
  if [ -n "${SSH_AUTH_SOCK:-}" ] && [ ! -S "$SSH_AUTH_SOCK" ]; then
    system_sock="$(launchctl getenv SSH_AUTH_SOCK 2>/dev/null)" || system_sock=""
    [ -S "$system_sock" ] && SSH_AUTH_SOCK="$system_sock" && export SSH_AUTH_SOCK
  fi
  ssh_command="${GIT_SSH_COMMAND:-$(sgit config --get core.sshCommand || echo ssh)}"
  ssh_command="$ssh_command -o BatchMode=yes -o ConnectTimeout=10"
  set -m
  GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_SSH_COMMAND="$ssh_command" \
    sgit -c commit.gpgsign=false "$@" </dev/null >>"$log_file" 2>&1 &
  job=$!
  set +m
  (
    trap 'kill "$sleeper" 2>/dev/null; exit 0' TERM
    sleep "$SYNC_TIMEOUT" &
    sleeper=$!
    wait "$sleeper" && kill -TERM -"$job" 2>/dev/null &&
      log "stopped git $1 after $SYNC_TIMEOUT seconds"
  ) >/dev/null 2>&1 &
  watchdog=$!
  wait "$job"
  code=$?
  kill "$watchdog" 2>/dev/null
  return "$code"
}

scan() {
  held=""
  flagged=""
  staged="$git_dir/memory-sync.staged"
  rm -rf "$staged"
  if mkdir "$staged" && sgit diff --cached --name-only --no-renames --diff-filter=d -z >"$staged.list" &&
    sgit checkout-index -z --stdin --prefix="$staged/" <"$staged.list" 2>>"$log_file"; then
    report="$(cd "$staged" && betterleaks fs --no-banner --no-color --redact --log-level error --exit-code=3 --jsonl --output=- . 2>>"$log_file")"
    code=$?
  else
    code=1
  fi
  rm -rf "$staged" "$staged.list"
  [ "$code" = 0 ] && return 0
  [ "$code" = 3 ] &&
    flagged="$(printf '%s\n' "$report" | jq -r 'select(.finding) | .finding.location.path | ltrimstr("./")' 2>/dev/null | sort -u)"
  if [ -z "$flagged" ]; then
    sgit reset -q >>"$log_file" 2>&1
    held=scan
    log "stopped: the secret scan failed"
    return 1
  fi
  held="$(printf '%s\n' "$flagged" | wc -l | tr -d ' ')"
  log "held back: $(printf '%s' "$flagged" | tr '\n' ' ')"
  printf '%s\n' "$flagged" | while IFS= read -r file; do
    sgit reset -q -- "$file" >>"$log_file" 2>&1
  done
}

unpushed_since() {
  if sgit rev-parse -q --verify '@{u}' >/dev/null 2>&1; then
    sgit log --format=%ct '@{u}..HEAD' 2>/dev/null | tail -n 1
  else
    sgit log --format=%ct 2>/dev/null | tail -n 1
  fi
}

sync_store() {
  safe || return 0
  lock || return 0
  if [ -f "$log_file" ] && [ "$(wc -c <"$log_file")" -gt "$LOG_LIMIT" ]; then
    tail -n 200 "$log_file" >"$log_file.tmp" && mv -f "$log_file.tmp" "$log_file"
  fi
  if [ -d "$git_dir/rebase-merge" ] || [ -d "$git_dir/rebase-apply" ]; then
    log "skipped: a rebase is in progress"
    return 0
  fi
  read_status
  sgit add -A >>"$log_file" 2>&1 || {
    log "git add failed"
    return 0
  }
  was="$held"
  held=""
  if ! sgit diff --cached --quiet && ! scan; then
    write_status
    return 0
  fi
  [ "$held" = "$was" ] || write_status
  if ! sgit diff --cached --quiet; then
    keys="$(sgit diff --cached --name-only | awk '
      { key = $0; sub(/\/[^\/]*$/, "", key) }
      !(key in seen) { seen[key] = 1; out = out (n++ ? ", " : "") key }
      END { print out }')"
    sgit -c commit.gpgsign=false commit -q -m "sync: $keys" >>"$log_file" 2>&1 || {
      log "git commit failed"
      return 0
    }
  fi
  sgit remote get-url origin >/dev/null 2>&1 || return 0
  sgit rev-parse -q --verify HEAD >/dev/null 2>&1 || return 0
  upstream=0
  ahead=1
  stash=--no-autostash
  [ -z "$held" ] || stash=--autostash
  if sgit rev-parse -q --verify '@{u}' >/dev/null 2>&1; then
    upstream=1
    ahead="$(sgit rev-list --count '@{u}..HEAD' 2>/dev/null)" || ahead=1
  fi
  now="$(date +%s)"
  if [ "${1:-}" = --throttle ] && [ "$ahead" = 0 ] && [ -n "$synced" ] &&
    [ "$((now - synced))" -lt "$SYNC_EVERY" ]; then
    return 0
  fi
  if [ "$upstream" = 1 ]; then
    if ! net fetch -q ||
      ! sgit -c commit.gpgsign=false rebase -q "$stash" '@{u}' </dev/null >>"$log_file" 2>&1; then
      if [ -d "$git_dir/rebase-merge" ] || [ -d "$git_dir/rebase-apply" ]; then
        sgit rebase --abort >>"$log_file" 2>&1
        conflict=1
        log "conflict: the rebase is aborted and the local commits are kept"
      else
        log "pull failed"
      fi
      unpushed="$(unpushed_since)"
      write_status
      return 0
    fi
    conflict=""
    ahead="$(sgit rev-list --count '@{u}..HEAD' 2>/dev/null)" || ahead=1
  fi
  if [ "$ahead" != 0 ]; then
    if [ "$upstream" = 1 ]; then
      net push -q
    else
      net push -q -u origin HEAD
    fi || {
      log "push failed"
      unpushed="$(unpushed_since)"
      write_status
      return 0
    }
  fi
  synced="$now"
  unpushed=""
  write_status
}

spawn() {
  set -m
  nohup /bin/sh "$0" sync --throttle </dev/null >/dev/null 2>&1 &
  set +m
}

command="${1:-}"
[ "$#" -gt 0 ] && shift
case "$command" in
  start | end)
    [ -d "$git_dir" ] || exit 0
    hook_cwd
    if ! project "$cwd"; then
      if [ "$command" = start ] && [ -n "$mem" ] && [ -n "$url" ]; then
        case "$(readlink "$mem" 2>/dev/null)" in
          "$store"/*) rm -f -- "$mem" && foreign=1 ;;
        esac
        [ "$foreign" = 1 ] && command -v jq >/dev/null 2>&1 && jq -nc --arg m "No memory is loaded, because $why." '{systemMessage: $m}'
      fi
      exit 0
    fi
    target="$(readlink "$mem" 2>/dev/null)"
    if [ "$command" = start ] && ! { [ -d "$dest" ] && [ "$target" = "$dest" ]; }; then
      safe || exit 0
      link
    fi
    record_host
    spawn
    [ "$command" = start ] && notice
    exit 0
    ;;
  sync)
    [ -d "$git_dir" ] || exit 0
    sync_store "$@"
    exit 0
    ;;
  status)
    if [ ! -d "$git_dir" ]; then
      echo "store: $store is not a Git clone"
      exit 1
    fi
    safe || exit 1
    show_status "${1:-$PWD}"
    exit
    ;;
  path)
    [ -d "$git_dir" ] || exit 1
    project "${1:-$PWD}" || exit 1
    safe || exit 1
    printf '%s\n' "$dest"
    ;;
  link)
    verbose=1
    if [ ! -d "$git_dir" ]; then
      say "Not synced: $store is not a Git clone."
      exit 0
    fi
    if ! project "${1:-$PWD}"; then
      say "Not synced: $why."
      exit 0
    fi
    safe || exit 0
    link && record_host
    exit 0
    ;;
  *)
    printf 'Usage: sync.sh start|end|sync|status [dir]|path [dir]|link [dir]\n' >&2
    exit 0
    ;;
esac
