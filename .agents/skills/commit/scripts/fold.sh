#!/bin/sh
#
# Fold the fixup!, squash!, and amend! commits of the current branch into their
# targets. The rebase runs in a temporary worktree, so the files and the staged
# changes of the main one never change. The branch moves only when the folded
# history gives exactly the same files.
#
# With a todo file, the rebase uses its list of commits, from the oldest target,
# to join or reorder them.
#
# Usage: fold.sh <oldest-target-commit> [todo-file]
#
# Exit status: 1 when the fold is not possible, and then the branch is unchanged.

set -eu

fail() {
  echo "fold: $1" >&2
  exit 1
}

[ $# -eq 1 ] || [ $# -eq 2 ] || fail "usage: fold.sh <oldest-target-commit> [todo-file]"
editor=:
if [ $# -eq 2 ]; then
  [ -s "$2" ] || fail "no todo file $2"
  FOLD_TODO="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
  export FOLD_TODO
  # shellcheck disable=SC2016
  editor='cp "$FOLD_TODO"'
fi

target="$(git rev-parse --verify --quiet "$1^{commit}")" || fail "no commit $1"
branch="$(git symbolic-ref --quiet HEAD)" || fail "HEAD is not on a branch"
old="$(git rev-parse HEAD)"
git merge-base --is-ancestor "$target" "$old" || fail "$1 is not in the current branch"

if base="$(git rev-parse --verify --quiet "$target^")"; then
  range="$base..$old"
else
  base=--root
  range="$old"
fi
[ -z "$(git rev-list --merges "$range")" ] || fail "a merge commit is after $1"

tmp="$(mktemp -d "${TMPDIR:-/tmp}/fold.XXXXXX")"
cleanup() {
  git worktree remove --force "$tmp/tree" >/dev/null 2>&1 || true
  rm -rf "$tmp"
  git worktree prune
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

# A clean filter can make a committed file look modified, which stops the rebase.
count="${GIT_CONFIG_COUNT:-0}"
git config --name-only --get-regexp '^filter\..*\.(clean|smudge|process)$' >"$tmp/filters" || true
while IFS= read -r key; do
  case "$key" in
    *.process) value= ;;
    *) value='cat' ;;
  esac
  export "GIT_CONFIG_KEY_$count=$key" "GIT_CONFIG_VALUE_$count=$value"
  count=$((count + 1))
done <"$tmp/filters"
export GIT_CONFIG_COUNT="$count"

git worktree add --quiet --detach "$tmp/tree" "$old"
if ! GIT_SEQUENCE_EDITOR="$editor" GIT_EDITOR=: git -C "$tmp/tree" rebase -i --autosquash "$base" >"$tmp/log" 2>&1; then
  cat "$tmp/log" >&2
  git -C "$tmp/tree" rebase --abort >/dev/null 2>&1 || true
  fail "the rebase stopped, see the output above"
fi

new="$(git -C "$tmp/tree" rev-parse HEAD)"
[ "$new" != "$old" ] || fail "no commit to fold"
[ "$(git rev-parse "$new^{tree}")" = "$(git rev-parse "$old^{tree}")" ] || fail "the folded history gives different files"
git update-ref -m "fold: into $(git rev-parse --short "$target")" "$branch" "$new" "$old"

git log --oneline "$new" --not "$target" | cat
echo "previous tip: $old"
