# npm-global plugin

Wraps the `npm` command to automatically track global npm packages in a `package.json`.

To use it, add `npm-global` to the plugins array in your zshrc file:

```zsh
plugins=(... npm-global)
```

## Usage

| Command                | Description                                                 |
| ---------------------- | ----------------------------------------------------------- |
| `npm global dump`      | Write the manifest from the installed global dependencies   |
| `npm global update`    | Update every global dependency and dump the manifest        |
| `npm global update -i` | Run an interactive update with `taze` and dump the manifest |
| `npm global install`   | Install every dependency specified in the manifest          |
| `npm global --help`    | Show the help, also for `dump` and `update`                 |
| `npm global <command>` | Run any other `npm` command with the `--global` flag        |

For example, `npm global install cowsay` runs `npm --global install cowsay`. Commands without `global` are passed through unchanged, and `npm install --global` works in the same way as `npm global install`.

After each global change, the plugin updates the manifest. With [nodenv](https://github.com/nodenv/nodenv), new binaries are available immediately.

## Settings

- `NPM_GLOBAL_DIR`: directory storing the global `package.json`. Defaults to `${XDG_CONFIG_HOME:-~/.config}/npm`.
