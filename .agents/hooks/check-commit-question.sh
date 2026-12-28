#!/bin/sh
#
# PreToolUse on AskUserQuestion (Pi: ask_user_question): a question that proposes a commit or a fold
# needs the commit skill in context, and one dialog holds one such question.
# Else exit 2. The change block itself is not checked, because the transcript
# can hold a summary in place of the text that the user saw.
# A missing transcript passes.

set -u

case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac

input="$(cat)"
count="$(printf '%s' "$input" | jq -r '
  [.tool_input | (.questions // [.]) | arrays[] | objects | .question | strings
    | select(test("(^|[.!?:)]\\s+)(commit|amend|fold(?=[^?\\n]* into\\b))\\b(?! (question|message|history|handoff|hook|skill|flow))[^?\\n]*\\?"; "i")
        or test("\\b(should i|shall i|may i|can i|do i|want me to|like me to|ok to) (commit|amend|fold)\\b"; "i"))]
  | length' 2>/dev/null)" || exit 0
case "$count" in
  '' | 0) exit 0 ;;
  1) ;;
  *)
    echo "This dialog holds $count commit or fold questions. Follow step 5 of the commit skill: show the change block of one action in a message, ask about that action, run it, then go to the next." >&2
    exit 2
    ;;
esac

transcript="$(printf '%s' "$input" | jq -r '.transcript_path // empty' 2>/dev/null)"
[ -f "$transcript" ] || exit 0
perl -ne 'BEGIN { $rc = 1 }
  if (m{"skill":"commit"|<command-name>/commit<|<skill name=\\"commit\\"|"(?:file_)?path":"[^"]*skills/commit/SKILL\.md"}) { $rc = 0; last }
  END { $? = $rc }' "$transcript" && exit 0

echo "This question proposes a commit or a fold, but the commit skill is not loaded. Load it now and follow it: show the change block of one action in a message, then ask about that action." >&2
exit 2
