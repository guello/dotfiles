#!/bin/sh
#
# PreToolUse (Write, Edit, MultiEdit): stop a new test file, or a change that
# adds test cases to a test file, in a Git work tree, once for each session and
# path, and show the bar that a kept test must meet. A second change of the same
# path goes through. Ignored paths and files outside a work tree pass.

set -u

case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac

input="$(cat)"
fields="$(printf '%s' "$input" | jq -r '@sh "tool=\(.tool_name // "") fp=\(.tool_input.file_path // "") sid=\(.session_id // "")"' 2>/dev/null)" || exit 0
eval "$fields"
case "$tool" in
  Write | Edit | MultiEdit) ;;
  *) exit 0 ;;
esac
[ -n "$fp" ] || exit 0

case "$fp" in
  /*) abs="$fp" ;;
  *) abs="$PWD/$fp" ;;
esac

name="${abs##*/}"
case "$name" in
  *.test.* | *.spec.* | test_*.py | *_test.* | *.bats) ;;
  *.ts | *.tsx | *.mts | *.cts | *.js | *.jsx | *.mjs | *.cjs | *.py | *.sh | *.rb | *.go)
    case "$abs" in
      */__tests__/* | */tests/* | */test/*) ;;
      *) exit 0 ;;
    esac
    ;;
  *) exit 0 ;;
esac

if [ -e "$abs" ]; then
  # shellcheck disable=SC2016
  added="$(printf '%s' "$input" | jq -r --rawfile file "$abs" '
    def cases: [scan("(?m)^[ \\t]*(?:(?:it|test)(?:\\.(?:each|only|skip|todo|concurrent|fails)[^(\\n]*)*[ \\t]*\\(|def test_|@test |func Test)")] | length;
    .tool_input as $t
    | if .tool_name == "Write" then ($t.content // "" | cases) - ($file | cases)
      else ([$t.new_string // "", ($t.edits // [])[]?.new_string // ""] | join("\n") | cases)
        - ([$t.old_string // "", ($t.edits // [])[]?.old_string // ""] | join("\n") | cases)
      end' 2>/dev/null)" || exit 0
  [ "${added:-0}" -gt 0 ] 2>/dev/null || exit 0
  noun=cases
  [ "$added" -eq 1 ] && noun=case
  what="This change adds $added test $noun to"
else
  [ "$tool" = Write ] || exit 0
  what="This change writes the new test file"
fi

dir="${abs%/*}"
while [ -n "$dir" ] && [ ! -d "$dir" ]; do dir="${dir%/*}"; done
top="$(git -C "${dir:-/}" rev-parse --show-toplevel 2>/dev/null)" || exit 0
real="$(cd -P -- "${dir:-/}" && pwd -P)" || exit 0
abs="${real%/}${abs#"$dir"}"
git -C "$top" -c core.fsmonitor=false check-ignore -q -- "$abs" 2>/dev/null && exit 0

state="${TMPDIR:-/tmp}"
state="${state%/}/agents-new-test/${sid:-ppid-$PPID}"
key="$(printf '%s' "$abs" | cksum | cut -d ' ' -f 1)"
[ -e "$state/$key" ] && exit 0
mkdir -p "$state" && : >"$state/$key" || exit 0

cat >&2 <<EOF
$what ${abs#"$top"/}. Keep a test only when the defect is silent and costly, and a type check, a lint rule, or one run cannot catch it: a security or permission gate, data loss, an external format or contract, or a bug that recurred.
When a case does not meet this bar, prove the change with a run and do not add the case.
When each case meets this bar, or when it is a temporary test that you delete before you finish, make the change again. In your report, name each test that you keep and the risk that it guards.
EOF
exit 2
