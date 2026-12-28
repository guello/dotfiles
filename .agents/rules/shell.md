# Shell

Applies to shell scripts, startup files, and containers.

## Header

- Bash and zsh scripts start with `#!/usr/bin/env bash` or `#!/usr/bin/env zsh`. POSIX sh scripts start with `#!/bin/sh`.
- A sourced-only file has a shebang only when editors and linters need it to detect the language.
- Trivial or self-describing files stay bare: rc files, alias lists, small hooks.
- When an executable needs a header, use: shebang, bare `#` spacer, description and required usage, blank line, code.
- Never close a header with a trailing `#`.

## Quoting

- Write a single word without quotes: `ZSH_THEME=squanchy`, `HIST_STAMPS=yyyy-mm-dd`, `alias pn=pnpm`.
- Use single quotes for literals with whitespace or special characters: `zstyle ':omz:update' frequency 7`.

## Zsh expansions

In native zsh, omit the quotes around an expansion unless one of these cases applies:

- The word mixes an expansion with whitespace or special characters: `"%{$fg[green]%}"`.
- An empty value must stay an argument: `cd "$dir"`.
- A command substitution is an argument or an array element, because zsh splits it: `print -r -- "$(date)"`.
- All arguments or all array elements: `"$@"`, `"${array[@]}"`.

In a path array, omit the quotes around `${var:+$var/bin}`, so that an unset optional path adds no empty entry.

## Paths and prompts

- Use `~/...` where tilde expansion applies.
- Close a `%F{...}` prompt color with `%f`, never `%{$reset_color%}`, or zle keeps the old color for completion highlights.

## Commands

- `plugin`, `brew`, `mas`, and `lts` are zsh functions under `~/.config/zsh`, not binaries.

## Containers

- OrbStack is the only container runtime. Never install Docker Desktop.
