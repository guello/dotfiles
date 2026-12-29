#!/usr/bin/env bash
#
# Delete one Claude Code session and its local data.
#
# Usage: delete.sh [-s] [-j <job id>]... [-t <transcript>]... <session id>
#
#   -s  stop the jobs before their removal
#   -j  a background job of the session, removed with `claude rm`
#   -t  a transcript of the session
#
# Exits with 1 and one message when a job stays: then no file is deleted.
# Exits with 0 after the delete, with one message for each failure.

config=${CLAUDE_CONFIG_DIR:-$HOME/.claude}
pi=${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}
state=${XDG_STATE_HOME:-$HOME/.local/state}
uuid='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
job_id='^[0-9a-f]{8}$'
paths=()
jobs=()
is_stop=

fail() {
  printf '%s\n' "$1"
  exit 1
}

while getopts 'sj:t:' option; do
  case $option in
    s) is_stop=1 ;;
    j)
      [[ $OPTARG =~ $job_id ]] || fail "Not a job id: $OPTARG"
      jobs+=("$OPTARG")
      paths+=("$config/jobs/$OPTARG")
      ;;
    t) paths+=("$OPTARG" "${OPTARG%.jsonl}") ;;
    *) exit 2 ;;
  esac
done
shift $((OPTIND - 1))
id=$1
[[ $id =~ $uuid ]] || fail "Not a session id: $id"
for path in "${paths[@]}"; do
  case $path in
    "$config"/projects/*/"$id" | "$config"/projects/*/"$id.jsonl" | "$config"/jobs/*) ;;
    *) fail "Not a path of the session: $path" ;;
  esac
done

for folder in file-history session-env tasks uploads; do
  paths+=("$config/$folder/$id")
done
paths+=("$config/debug/$id.txt")
for suffix in json lock commits; do
  paths+=("$config/security/security_warnings_state_$id.$suffix")
done
for path in "$config/todos/$id"* "$pi"/sessions/*/*_"$id".jsonl "$pi"/sessions/*/*_"$id"-*.jsonl; do
  paths+=("$path")
done
if grep -qF -- "$id" "$config/jobs/${id:0:8}/state.json" 2>/dev/null; then
  paths+=("$config/jobs/${id:0:8}")
fi
for record in "$config"/sessions/*.json; do
  grep -qE "\"sessionId\": *\"$id\"" "$record" 2>/dev/null || continue
  pid=$(grep -oE '"pid": *[0-9]+' "$record" | grep -oE '[0-9]+' | head -n 1)
  [[ -n $pid ]] && ! kill -0 "$pid" 2>/dev/null && paths+=("$record")
done

run_claude() {
  local errors output code
  errors=$(mktemp) || return 1
  output=$(claude "$@" 2>"$errors")
  code=$?
  message=$(cat "$errors")
  message=${message:-$output}
  message=$(sed '/[^[:space:]]/,$!d' <<<"$message" | head -n 1)
  rm -f "$errors"
  [[ $message == 'No session matching'* ]] && return 0
  return $code
}

for job in "${jobs[@]}"; do
  if [[ -n $is_stop ]]; then
    run_claude stop "$job" || fail "$message"
  fi
  run_claude rm "$job" || fail "$message"
done

filter_lines() {
  local file=$1 needle=$2 copy=$1.delete.$$
  [[ -f $file ]] || return 0
  grep -qF -- "$needle" "$file" || return 0
  cp -p "$file" "$copy" || return 2
  grep -vF -- "$needle" "$file" >"$copy"
  [[ $? -le 1 ]] || {
    rm -f "$copy"
    return 2
  }
  mv "$copy" "$file"
}

errors=$(rm -rf -- "${paths[@]}" 2>&1) || printf '%s\n' "Couldn't delete some files: $errors"
for target in "$config/history.jsonl:\"sessionId\":\"$id\"" "$state/name-session/index.tsv:"$'\t'"$id"$'\t'; do
  file=${target%%:*}
  errors=$(filter_lines "$file" "${target#*:}" 2>&1) || printf '%s\n' "Couldn't update $file: $errors"
done
exit 0
