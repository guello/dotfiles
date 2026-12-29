#!/bin/sh
#
# PreToolUse (Edit|Write|Bash): block a dash, a /Users or /home path, or a home
# reference in a file that Git can track, a new comment in a code file, and STE
# breaks in prose and in commit, tag, and gh text where STE applies. The folder
# resolves before the Git probes, so a link from an ignored folder cannot hide a
# tracked file. Pre-push runs --diff, and the check-comments Git hook runs --staged.

set -u

case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac

case "$0" in
  */*) lib="${0%/*}/lib/writing.py" ;;
  *) lib=lib/writing.py ;;
esac
[ -f "$lib" ] || exit 0

python=python3
pyenv="${PYENV_ROOT:-$HOME/.pyenv}"
version="${PYENV_VERSION:-}"
[ -n "$version" ] || { read -r version <"$pyenv/version"; } 2>/dev/null
version="${version%%:*}"
[ -n "$version" ] && [ -x "$pyenv/versions/$version/bin/python3" ] && python="$pyenv/versions/$version/bin/python3"

check() {
  "$python" -I -B -S "$lib" "$@"
  [ "$?" -ne 2 ] || exit 2
  exit 0
}

[ "${1:-}" = --staged ] && check staged </dev/null
[ "${1:-}" = --diff ] && check diff "${2:-}" "${3:-}" "${4:-}" </dev/null

fields="$(jq -r 'def text: . // "" | tostring;
  .tool_input as $t | @sh "cmd=\($t.command | text) fp=\($t.file_path | text) em=\("\u2014") en=\("\u2013")",
  @sh "new=\($t.content // ([$t.new_string, ($t.edits // [])[]?.new_string?] | map(text) | join("\n")) | text)",
  @sh "input=\(tojson)"' 2>/dev/null)" || exit 0
eval "$fields"

case "$cmd" in
  "") ;;
  *git*" commit"* | *git*" tag "* | *"gh pr "* | *"gh issue "* | *"gh release "* | *"gh api "*claude.ai/*)
    printf '%s' "$input" | check command
    exit "$?"
    ;;
  *) exit 0 ;;
esac

[ -n "$fp" ] && [ -n "$new" ] || exit 0
case "$fp" in
  /*) abs="$fp" ;;
  *) abs="$PWD/$fp" ;;
esac

case "$abs" in
  *.md | *.mdx) prose=1 notes=0 ;;
  *)
    prose=0
    case "$new" in
      *//* | *'/*'* | *'#'* | *--*) notes=1 ;;
      *) notes=0 ;;
    esac
    ;;
esac
case "$new" in
  *"$em"* | *"$en"* | */Users/* | */home/*) paths=1 ;;
  *) paths=0 ;;
esac
# shellcheck disable=SC2016
case "$new" in
  *'~/'* | *'$HOME/'* | *'${HOME}/'*) refs=1 ;;
  *) refs=0 ;;
esac
[ "$prose$paths$refs$notes" = 0000 ] && exit 0

dir="${abs%/*}"
while [ -n "$dir" ] && [ ! -d "$dir" ]; do dir="${dir%/*}"; done
real="$(cd -P -- "${dir:-/}" 2>/dev/null && pwd -P)" || exit 0
abs="${real%/}${abs#"$dir"}"
store="$(cd -P -- "${AGENTS_MEMORY_DIR:-$HOME/.agents/memory}" 2>/dev/null && pwd -P)" &&
  case "$abs" in
    "$store"/*) exit 0 ;;
  esac
info="$(git -C "${dir:-/}" rev-parse --path-format=absolute --show-toplevel --git-common-dir 2>/dev/null)" || exit 0
nl='
'
top="${info%%"$nl"*}"
if [ "${info#*"$nl"}" = "$HOME/.git" ]; then
  refs=0
elif [ "$prose" = 1 ]; then
  [ "$(git -C "$top" config --type=bool --get agents.ste 2>/dev/null)" = true ] || prose=0
fi
[ "$prose$paths$refs$notes" = 0000 ] && exit 0
git -C "$top" -c core.fsmonitor=false check-ignore -q -- "$abs" 2>/dev/null && exit 0

printf '%s' "$input" | check file "$abs" "$top" "$refs" "$prose" "$notes"
exit "$?"
