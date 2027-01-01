#!/bin/sh
#
# Print the rows of the @ menu for the `fileSuggestion` setting.
#
# Usage: suggest.sh < input.json
#
# Prints the rows that the mod prepared for the typed text, else runs suggest.ts.

input=$(cat)
query=${MENTIONS_TYPED#@}

is_typed_in_terminal() {
  [ -n "$MENTIONS_TYPED" ] || return 1
  case $input in
    *"\"query\":\"$query\""*) ;;
    *) return 1 ;;
  esac
}

print_prepared() {
  printf '%s\n' "$MENTIONS_PREPARED" | awk -v mark="	@$query" '
    /^\t/ { is_match = $0 == mark; is_found = is_found || is_match; next }
    is_match
    END { exit !is_found }
  '
}

if is_typed_in_terminal; then
  print_prepared && exit
fi

scripts=$(cd "$(dirname "$0")" && pwd) || exit
cd "$HOME" || exit
printf '%s' "$input" | node "$scripts/suggest.ts"
