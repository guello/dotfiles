#!/bin/sh
#
# PreToolUse on Agent (Claude Code only): a general subagent needs a model in
# the call, because the default of CLAUDE_CODE_SUBAGENT_MODEL can be a cheaper
# one. Else exit 2. Types with their own model and forks pass.

set -u

case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac

jq -e '.tool_input
  | ((.subagent_type // "") | IN("", "general-purpose", "claude"))
    and ((.model // "") == "")' >/dev/null 2>&1 || exit 0

echo "This subagent call names no model, so it runs on the default, ${CLAUDE_CODE_SUBAGENT_MODEL:-the model of this session}. Make the call again with the model that fits the task. For design, builds, and reviews, use your own model." >&2
exit 2
