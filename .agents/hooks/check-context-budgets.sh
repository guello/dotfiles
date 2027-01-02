#!/bin/sh
#
# PostToolUse (Edit|Write): measure an agentic document with count_tokens.py. A cap
# breach exits 2. A target breach returns additionalContext, because Claude Code
# drops stderr on exit 0. Memory notes are skipped, but the memory index loads at
# startup. The folder is resolved first, so a link cannot reach a skipped pattern.

set -u

case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac

script="$HOME/.agents/skills/agent-config/scripts/count_tokens.py"
[ -f "$script" ] || exit 0

fp="$(jq -r '.tool_input.file_path // "" | tostring' 2>/dev/null)" || exit 0
case "$fp" in
  *.md) ;;
  *) exit 0 ;;
esac

case "$fp" in
  /*) abs="$fp" ;;
  *) abs="$PWD/$fp" ;;
esac
[ -f "$abs" ] || exit 0
dir="$(cd -P -- "${abs%/*}/" 2>/dev/null && pwd -P)" || exit 0
abs="${dir%/}/${abs##*/}"
store="$(cd -P -- "${AGENTS_MEMORY_DIR:-$HOME/.agents/memory}" 2>/dev/null && pwd -P)" || store=/dev/null/memory

case "$abs" in
  */.system/* | */.claude/jobs/* | */.claude/worktrees/* | */.claude/projects/*/tool-results/*) exit 0 ;;
  */.claude/projects/*/memory/MEMORY.md | "$store"/*/MEMORY.md) ;;
  */.claude/projects/*/memory/* | "$store"/*) exit 0 ;;
  */.agents/plans/* | */.claude/plans/* | /tmp/* | /private/tmp/* | /var/folders/* | /private/var/folders/*) exit 0 ;;
  */AGENTS.md | */CLAUDE.md | */MEMORY.md | */SKILL.md) ;;
  */.agents/*.md | */.claude/*.md | */.pi/*.md) ;;
  *) exit 0 ;;
esac

case "$abs" in
  */.claude/projects/*/memory/* | "$store"/*) ;;
  *)
    top="$(git -C "${abs%/*}" rev-parse --show-toplevel 2>/dev/null)" || exit 0
    git -C "$top" -c core.fsmonitor=false check-ignore -q -- "$abs" 2>/dev/null && exit 0
    ;;
esac

python=python3
pyenv="${PYENV_ROOT:-$HOME/.pyenv}"
version="${PYENV_VERSION:-}"
[ -n "$version" ] || { read -r version <"$pyenv/version"; } 2>/dev/null
version="${version%%:*}"
[ -n "$version" ] && [ -x "$pyenv/versions/$version/bin/python3" ] && python="$pyenv/versions/$version/bin/python3"

report="$("$python" "$script" "$abs" --hook 2>/dev/null)"
status=$?
[ "$status" -le 1 ] || exit 0
[ -n "$report" ] || exit 0

if [ "$status" -eq 1 ]; then
  printf 'The file is written, but it is over a hard cap from context-budgets.md. Split it, scope it, or move detail to a reference before you continue. Do not weaken a line to make room.\n%s\n' "$report" >&2
  exit 2
fi

jq -n --arg report "$report" '{hookSpecificOutput: {hookEventName: "PostToolUse",
  additionalContext: ("The file is above a target from context-budgets.md and under its cap.\n" + $report)}}'
exit 0
