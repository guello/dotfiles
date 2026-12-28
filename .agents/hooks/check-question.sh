#!/bin/sh
#
# Stop (Claude Code, Pi through its lib/question.ts): when the last
# message closes with a written approval question, exit 2 once for each turn, so
# that the agent asks it with the question tool. Code, quotes, and the status
# lines of background jobs do not count. A run with no user to answer passes.

set -u

case "${CLAUDE_CODE_ENTRYPOINT:-}" in
  sdk-*) exit 0 ;;
esac
case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac

found="$(jq -r '
  if .stop_hook_active == true then false else
    (.last_assistant_message // "" | tostring)
    | gsub("```[\\s\\S]*?```"; "")
    | gsub("`[^`\\n]*`"; "code")
    | gsub("\"[^\"\\n]*\"|\u201c[^\u201d\\n]*\u201d"; "quote")
    | [splits("\\n[ \\t]*\\n") | select(test("\\S")) | select(test("^\\s*(result|needs input|failed|sources):"; "i") | not)]
    | (last // "")
    | test("(^|[.!:*] *|, )do you want (to|the|a) [^?]*\\?|\\b(want me to|like me to|shall (i|we)|should (i|we)|may i|can i (go ahead|proceed|continue)|(ok|okay|fine) (to|if i)|do you (approve|agree|confirm))\\b[^?]*\\?"; "i")
  end' 2>/dev/null)" || exit 0
[ "$found" = true ] || exit 0

echo "Your message closes with a written approval question. Ask it now with the question tool: AskUserQuestion in Claude Code, ask_user_question in Pi. Name each action and its target in the question, and put the recommended choice first. Do not repeat your report. When that tool is missing or gives no answer, end the turn and leave the written question as it is." >&2
exit 2
