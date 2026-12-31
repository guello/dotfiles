# Zsh

Plugins, themes, functions, and aliases for [Oh My Zsh](https://ohmyz.sh), which loads this folder as `ZSH_CUSTOM`. The startup files, such as [`.zshrc`](../../.zshrc), are in the home folder.

## Plugins

| Plugin                                   | What it does                                                     |
| ---------------------------------------- | ---------------------------------------------------------------- |
| [`brewfile`](plugins/brewfile)           | Wraps `brew` to keep the global Brewfile in sync                 |
| [`completions`](plugins/completions)     | Creates and caches the completions of other command-line tools   |
| [`git-shortcuts`](plugins/git-shortcuts) | Makes a short shell alias for each Git alias, such as `gst`      |
| [`google`](plugins/google)               | Searches Google in the default browser                           |
| [`launchd`](plugins/launchd)             | Installs and repairs the [launch agents](../launchd) of the user |
| [`lts`](plugins/lts)                     | Finds and installs the latest Node.js, Python, and Ruby          |
| [`mole`](plugins/mole)                   | Extends `mo` with Docker cleanup and full app uninstalls         |
| [`name-check`](plugins/name-check)       | Checks if project names are free on GitHub, npm, and domains     |
| [`npm-global`](plugins/npm-global)       | Wraps `npm` to record the global packages in a `package.json`    |
| [`plugin`](plugins/plugin)               | Loads and updates Zsh plugins                                    |
| [`quarantine`](plugins/quarantine)       | Manages the macOS quarantine attribute of files and folders      |

To add a plugin:

1. Create `plugins/<name>/<name>.plugin.zsh` and a `README.md` next to it. Git ignores a name that starts with `zsh-`.
2. Add the name to the `plugins` array in `.zshrc`.

## Themes

Set `ZSH_THEME` in `.zshrc` to one of these names:

- [`squanchy`](themes/squanchy.zsh-theme): shows the Git status, the versions of the runtimes and package managers, and the available updates. This is the active theme.
- [`host`](themes/host.zsh-theme): shows the user, the host, and the current folder.
- [`shell`](themes/shell.zsh-theme): shows only the version of Zsh.

## Functions

- `ask [-c] [-r] <question>`: sends one question to a model through Pi and shows the answer with commands in color. Put the question in quotes. `-c` or `--continue` continues the last conversation, and `-r` or `--raw` shows the raw answer.
- `compinit`: replaces the Zsh function at startup. It skips the audit of the completion folders when none of them changed.
- `lss [<folder>...]`: shows the size of each subfolder, largest first.
- `mkdircd <folder>`: creates a folder and goes to it.
- `rmm <name>...`: deletes each folder with that name below the current folder, such as `rmm node_modules`.

> [!CAUTION]
> `rmm` does not ask for confirmation and does not use the Trash. You cannot get the folders back.

## Aliases and shortcuts

- [`aliases.zsh`](aliases.zsh): `ls`, `ll`, `pn` for `pnpm`, and `te` for TextEdit.
- [`directories.zsh`](directories.zsh): `~dev` for `~/Developer`, `~notes` for `~/Documents/Notes`, and `~icloud` for iCloud Drive. To use other folders, export `XDG_PROJECTS_DIR` and `NOTES_DIR` in `/etc/zshenv`.
- [`title.zsh`](title.zsh): shows the current folder in the title of the terminal.
