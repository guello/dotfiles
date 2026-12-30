#!/bin/sh
#
# Check an agent memory folder for the memory-review skill: the MEMORY.md
# index, the frontmatter and links of each note, merge leftovers, clash files,
# exact duplicates, and the age of each note. Prints one finding per line.
#
# Usage: check.sh <memory-dir>
#
# Exit status: 1 on a cap, limit, long, missing, frontmatter, type, key,
# conflict, clash, link, or same finding, 2 on bad usage, and 0 otherwise.

set -eu

TARGET=500
CAP=800
LINE_MAX=150
LINES_MAX=200
BYTES_MAX=25000
OLD_DAYS=90
LC_ALL=en_US.UTF-8
locale -a 2>/dev/null | grep -Eqix 'c\.utf-?8' && LC_ALL=C.UTF-8
export LC_ALL

dir="${1:-}"
dir="${dir%/}"
if [ -z "$dir" ] || [ ! -d "$dir" ]; then
  echo 'usage: check.sh MEMORY_DIR' >&2
  exit 2
fi
if [ ! -f "$dir/MEMORY.md" ]; then
  echo "usage: no MEMORY.md in $dir" >&2
  exit 2
fi
cd "$dir"
index=MEMORY.md
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

chars="$(sed 's/  */ /g' "$index" | wc -m | tr -d ' ')"
tokens=$(((chars * 10 + 17) / 34))
[ "$tokens" -ge 1 ] || tokens=1
lines="$(wc -l <"$index" | tr -d ' ')"
bytes="$(wc -c <"$index" | tr -d ' ')"
entries="$(grep -c '^- \[' "$index" || true)"
status=0

echo "index: $tokens tokens, $lines lines, $entries entries (target $TARGET, cap $CAP)"
if [ "$tokens" -gt "$CAP" ]; then
  echo "cap: $tokens > $CAP tokens"
  status=1
elif [ "$tokens" -gt "$TARGET" ]; then
  echo "target: $tokens > $TARGET tokens"
fi
if [ "$lines" -gt "$LINES_MAX" ] || [ "$bytes" -gt "$BYTES_MAX" ]; then
  echo "limit: $lines lines, $bytes bytes; Claude Code loads $LINES_MAX lines or 25KB"
  status=1
fi

find . -name '*.md' ! -path ./MEMORY.md ! -path './.*' ! -path '*/.*/*' | sed 's|^\./||' | sort >"$tmp/notes"

index="$index" max="$LINE_MAX" LC_ALL=C awk '
  BEGIN {
    max = ENVIRON["max"] + 0
    while ((getline line < ENVIRON["index"]) > 0) {
      n++; all = all "\n" line
      if (line !~ /^- \[/) continue
      chars = line
      gsub(/[\200-\277]/, "", chars)
      if (length(chars) > max) { printf "long: line %d, %d > %d characters\n", n, length(chars), max; bad = 1 }
      target = line
      if (sub(/^- \[[^]]*\]\(/, "", target) && sub(/\).*/, "", target) && target != "") {
        file = target
        if ((getline x < file) < 0) { printf "missing: line %d, %s\n", n, target; bad = 1 }
        close(file)
      }
    }
  }
  {
    if (!index(all, "](" $0 ")")) print "unindexed: " $0
  }
  END { exit bad }' "$tmp/notes" || status=1

if [ -s "$tmp/notes" ]; then
  # shellcheck disable=SC2016
  tr '\n' '\0' <"$tmp/notes" | xargs -0 awk '
    function trim(s) { gsub(/^[ \t"]+|[ \t"]+$/, "", s); return s }
    function finish(  t) {
      if (rel == "") return
      if (state != 2) { print "frontmatter: " rel ", missing"; bad = 1 }
      else {
        if (name == "") { print "frontmatter: " rel ", no name"; bad = 1 }
        if (description == "") { print "frontmatter: " rel ", no description"; bad = 1 }
        t = mtype != "" ? mtype : ltype
        if (t !~ /^(user|feedback|project|reference)$/) { print "type: " rel ", " (t == "" ? "none" : t); bad = 1 }
      }
      if (rel ~ /\.local(-[0-9]+)?\.md$/) { print "clash: " rel; bad = 1 }
    }
    FNR == 1 {
      finish()
      rel = FILENAME
      stem = rel; sub(/\.md$/, "", stem); files[stem] = 1
      base = stem; sub(/.*\//, "", base); files[base] = 1
      state = 0; fence = 0; parent = ""; name = ""; description = ""; mtype = ""; ltype = ""
      if ($0 == "---") { state = 1; next }
      state = 3
    }
    /^(<<<<<<<|>>>>>>>)( |$)|^=======$|^\|\|\|\|\|\|\|( |$)/ { print "conflict: " rel ", line " FNR; bad = 1; next }
    state == 1 {
      if ($0 == "---") { state = 2; next }
      if ($0 ~ /^[A-Za-z_][A-Za-z0-9_-]*:/) {
        key = $0; sub(/:.*/, "", key); value = $0; sub(/^[^:]*:/, "", value); value = trim(value)
        parent = key
        if (++count[rel, key] == 2) { print "key: " rel ", " key; bad = 1 }
        if (key == "name") { name = value; names[value] = 1 }
        else if (key == "description") description = value
        else if (key == "type") ltype = value
      } else if (parent == "metadata" && $0 ~ /^[ \t]+[A-Za-z_][A-Za-z0-9_-]*:/) {
        key = $0; sub(/^[ \t]+/, "", key); sub(/:.*/, "", key); value = $0; sub(/^[^:]*:/, "", value); value = trim(value)
        if (++count[rel, "metadata." key] == 2) { print "key: " rel ", metadata." key; bad = 1 }
        if (key == "type") mtype = value
      }
      next
    }
    /^[ \t]*(```|~~~)/ { fence = !fence; next }
    fence || $0 !~ /[A-Za-z0-9]/ { next }
    {
      if ((rel, $0) in seen) print "repeat: " rel ", line " FNR
      seen[rel, $0] = 1
      rest = $0
      while (match(rest, /\[\[[^]]+\]\]/)) {
        links[++nlinks] = rel SUBSEP substr(rest, RSTART + 2, RLENGTH - 4)
        rest = substr(rest, RSTART + RLENGTH)
      }
    }
    END {
      finish()
      for (i = 1; i <= nlinks; i++) {
        split(links[i], pair, SUBSEP)
        t = pair[2]; sub(/[|#].*/, "", t); t = trim(t); sub(/\.md$/, "", t)
        if (!(t in files) && !(t in names)) { print "link: " pair[1] ", [[" pair[2] "]]"; bad = 1 }
      }
      exit bad
    }' || status=1

  tr '\n' '\0' <"$tmp/notes" | xargs -0 cksum | awk '
    {
      sum = $1 " " $2; path = $0; sub(/^[^ ]+ [^ ]+ /, "", path)
      if (sum in first) { print "same: " path ", " first[sum]; bad = 1 } else first[sum] = path
    }
    END { exit bad }' || status=1
fi

top=""
head=""
if top="$(git rev-parse --show-toplevel 2>/dev/null)" &&
  ! git check-ignore -q MEMORY.md 2>/dev/null &&
  head="$(git rev-parse -q --short --verify HEAD 2>/dev/null)"; then
  prefix="$(git rev-parse --show-prefix)"
  echo "git: $top $head ${prefix%/}"
  git -c core.quotePath=false log --relative --format=%x40%ct --name-only -- . >"$tmp/log" 2>/dev/null || :
  {
    git -c core.quotePath=false diff --name-only --relative HEAD -- . &&
      git -c core.quotePath=false ls-files -o -- .
  } >"$tmp/dirty" 2>/dev/null || cp "$tmp/notes" "$tmp/dirty"
  while IFS= read -r path; do
    case "$path" in
      MEMORY.md) ;;
      *.md) if [ -f "$path" ]; then echo "uncommitted: $path"; fi ;;
    esac
  done <"$tmp/dirty"
else
  echo 'git: none'
  : >"$tmp/log"
  : >"$tmp/dirty"
fi

if [ -s "$tmp/notes" ]; then
  if stat -f %m "$index" >/dev/null 2>&1; then
    tr '\n' '\0' <"$tmp/notes" | xargs -0 stat -f '%m %N' >"$tmp/mtime"
  else
    tr '\n' '\0' <"$tmp/notes" | xargs -0 stat -c '%Y %n' >"$tmp/mtime"
  fi
  now="$(date +%s)"
  now="$now" old="$OLD_DAYS" awk '
    FILENAME == ARGV[1] { if (sub(/^@/, "")) at = $0; else if ($0 != "" && !($0 in changed)) changed[$0] = at; next }
    FILENAME == ARGV[2] { dirty[$0] = 1; next }
    {
      time = $1; path = $0; sub(/^[^ ]+ /, "", path)
      if ((path in changed) && !(path in dirty)) time = changed[path]
      days = int((ENVIRON["now"] - time) / 86400)
      if (days >= ENVIRON["old"] + 0) printf "%d %s\n", days, path
    }' "$tmp/log" "$tmp/dirty" "$tmp/mtime" | sort -rn | awk '{ days = $1; sub(/^[^ ]+ /, ""); print "old: " $0 ", " days " days" }'
fi

reviewed=never
[ -f .reviewed ] && { read -r reviewed <.reviewed || :; }
echo "reviewed: ${reviewed:-never}"

exit "$status"
