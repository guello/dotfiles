# launchd plugin

Installs your launch agents from a folder and repairs them each time a shell starts.

To use it, add `launchd` to the plugins array in your zshrc file:

```zsh
plugins=(... launchd)
```

## Usage

The plugin has no commands. Change a file in `~/.config/launchd`, then open a new shell:

| To                | Do this                                                          |
| ----------------- | ---------------------------------------------------------------- |
| Add an agent      | Add `<label>.plist`, where `<label>` is equal to its `Label` key |
| Change an agent   | Edit its plist                                                   |
| Turn an agent off | Set `<key>Disabled</key><true/>` in its plist                    |
| Remove an agent   | Delete its plist                                                 |

A label can contain letters, digits, periods, underscores, and hyphens.

The plugin never changes a launch agent that it did not install. It shows only errors.

## Settings

Set this variable before you load the plugin:

- `LAUNCHD_DIR`: folder of the agents. Defaults to `${XDG_CONFIG_HOME:-$HOME/.config}/launchd`.

> [!IMPORTANT]
> Do not delete `${XDG_STATE_HOME:-$HOME/.local/state}/launchd`. Without it, the plugin no longer recognizes the agents that it installed.
