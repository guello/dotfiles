#!/bin/sh
#
# PostToolUse (Edit|Write): run the formatter that the repository configures for
# the edited file. Only the global oxfmt runs, and only with a JSON config of the
# repository root that has no Tailwind or Svelte option, because node_modules, a
# TypeScript config, and these options can run code of an untrusted repository.
# Ruff takes its nearest configuration between the file and the repository root.

set -u

case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac

fp="$(jq -r '.tool_input.file_path // "" | tostring' 2>/dev/null)" || exit 0
case "$fp" in
  *.ts | *.tsx | *.js | *.jsx | *.mjs | *.cjs | *.css | *.json | *.md | *.mdx) tool=oxfmt ;;
  *.py) tool=ruff ;;
  *.rb) tool=rubocop ;;
  *.sh | *.bash) tool=shfmt ;;
  *) exit 0 ;;
esac
[ -f "$fp" ] || exit 0

case "$fp" in
  /*) root="${fp%/*}" ;;
  */*) root="$PWD/${fp%/*}" ;;
  *) root="$PWD" ;;
esac
dir="$root"
until [ -e "$root/.git" ]; do
  [ -n "$root" ] || exit 0
  root="${root%/*}"
done

case "$tool" in
  oxfmt)
    for config in .oxfmtrc.json .oxfmtrc.jsonc ''; do
      [ -n "$config" ] || exit 0
      [ -f "$root/$config" ] && break
    done
    command -v oxfmt >/dev/null 2>&1 || exit 0
    jq -e '[.. | objects | keys[] | select(test("tailwind|svelte"; "i"))] == []' \
      "$root/$config" >/dev/null 2>&1 || exit 0
    oxfmt -c "$root/$config" "$fp" >/dev/null 2>&1
    ;;
  ruff)
    command -v ruff >/dev/null 2>&1 || exit 0
    until [ -f "$dir/.ruff.toml" ] || [ -f "$dir/ruff.toml" ] ||
      grep -qs '^\[tool\.ruff' "$dir/pyproject.toml"; do
      [ "$dir" != "$root" ] || exit 0
      dir="${dir%/*}"
    done
    ruff format "$fp" >/dev/null 2>&1
    ;;
  rubocop)
    [ -f "$root/.rubocop.yml" ] && command -v rubocop >/dev/null 2>&1 &&
      rubocop --autocorrect --format quiet "$fp" >/dev/null 2>&1
    ;;
  shfmt)
    [ -f "$root/.editorconfig" ] && command -v shfmt >/dev/null 2>&1 &&
      shfmt --apply-ignore -w "$fp" >/dev/null 2>&1
    ;;
esac

exit 0
