#!/usr/bin/env bash

if [ -x /opt/homebrew/bin/brew ]; then
  eval "$(/opt/homebrew/bin/brew shellenv bash)"
elif [ -x /usr/local/bin/brew ]; then
  eval "$(/usr/local/bin/brew shellenv bash)"
fi

case "$-" in
  *i*) ;;
  *) return ;;
esac

if command -v zsh >/dev/null; then
  SHELL="$(command -v zsh)"
  export SHELL
  exec "$SHELL" -l
fi
