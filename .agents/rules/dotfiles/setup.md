# Shell setup

These rules apply only when `$HOME` is the active repository.

## Startup

- Secrets live in the macOS Keychain.
- First-machine setup needs explicit approval.

## Plugin output

- Use `print -ru2 -- '<command>: <message>'` for actionable diagnostics.

## Plugins and themes

- A plugin in `.config/zsh/plugins/<name>/` mirrors the oh-my-zsh layout: `<name>.plugin.zsh`, `README.md`, and a `_<command>` completion file per completable command.
- Resolve a supporting script through `${0:A:h}`.
- Plugin and completion files carry no header or comments beyond the required `#compdef` line, except a rare concise note on a non-obvious line.
- Supporting scripts open with a short comment header; the `README.md` owns description, usage, and settings in the exact oh-my-zsh format.
- A plugin setting with one value uses an uppercase name with the plugin or tool prefix, such as `NPM_GLOBAL_DIR`, never `CLAUDE_`.
- A plugin setting with a list is a lowercase array, such as `completions` or `plugins`, never an associative array.
- Name plugin helper functions `__<plugin>_*`: Claude Code shell snapshots drop functions with one leading underscore.
- A theme is one standalone `.config/zsh/themes/<name>.zsh-theme` file: no README, a description-only header, `ZSH_THEME_<NAME>_*` settings on top, and no `source`.

## Zsh pitfalls

- Never start a completion function with `emulate -L`, because `_files` then fails with `bad pattern`.
- Test a plugin that exports a variable under `env -u NAME`, because the agent shell inherits the exports of the user.

## Git hooks

- Git hooks live in `.config/git/hooks`.
- Never introduce Husky, a global `core.hooksPath`, or `init.templateDir`.
- The home repository sets `core.hooksPath` and the Pi filter include in its own `.git/config`, as the README Git section shows.
- A config hook in `.config/git/config` runs in every repository: it skips a missing tool, never runs a repository command, and makes no network call.
- `.config/git/osv.gitconfig` sends lockfile package names to osv.dev: load it only through an `includeIf` entry for an owner folder, never for a client.

## Git

- Shared Git settings live in the tracked `.config/git/config`; the ignored `~/.gitconfig` wins later and owns identity, signing key, and editor.

## Package ownership

- `.config/homebrew/Brewfile` owns applications and shell tooling, including shellcheck and shfmt.
- Use Homebrew for a Node-based tool only when it has no `node` dependency, such as the `vercel` cask. `agent-browser` is the one exception.
- `~/.npmrc` is untracked and holds the `npm login` token and local configuration. Never track it or copy its content.
- `.config/npm/package.json` owns global Node tools; the `npm-global` plugin refreshes it synchronously and offline after mutating global commands.
- The nodenv install hook restores the global tools for each Node version; Corepack owns pnpm.
- `brew check` wraps `brew bundle check --global`; `brew global install` applies the global Brewfile.
- `mole` (`mo`) owns macOS cleanup.

## Version managers

- nodenv, pyenv, and rbenv run as plain binaries over the shims on `PATH`: never add an `init` line, another version manager, or a shell wrapper function.
- Each manager's global `version` file is machine-local and untracked; `lts install` writes it and no repository file pins a runtime.

## Launch agents

Applies to user launch agents in `.config/launchd`.

- Track each agent as `.config/launchd/<label>.plist`. The filename stem must equal `Label`.
- Never delete `${XDG_STATE_HOME:-$HOME/.local/state}/launchd`: the plugin uses it to tell its jobs from unrelated ones.

### Plist contents

- For these agents, set `ProgramArguments` to `/bin/sh -c` with a short script. launchd does not perform shell expansion.
- The script exports `PATH` and `LANG`, runs `cd "$HOME"`, and ends with `exec <command> >/dev/null 2>>"$HOME/Library/Logs/<label>.log"`.
- Set the wrapper's `PATH` explicitly with `/opt/homebrew/bin:/usr/local/bin`. Never rely on `$HOMEBREW_PREFIX` in launchd.
- Never write `~`, a `/Users` path, or a bare binary outside the wrapper.
- Omit `ProcessType` by default. Choose `Background` only for work that can accept lower scheduling and I/O priority.

### Enabling and retiring

- `Disabled` is the declarative switch: `<false/>` for an active agent, `<true/>` to make the next shell unload the job.
- Never use `launchctl enable` or `disable`. Their external state overrides the plist.
