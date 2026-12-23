# npm-global plugin

Wraps the `npm` command to automatically track global npm packages in a `package.json`.

To use it, add `npm-global` to the plugins array in your zshrc file:

```zsh
plugins=(... npm-global)
```

## Usage

| Command                | Description                                                 |
| ---------------------- | ----------------------------------------------------------- |
| `npm dump`             | Write the manifest from the installed global dependencies   |
| `npm fresh`            | Update every global dependency and dump the manifest        |
| `npm fresh -i`         | Run an interactive update with `taze` and dump the manifest |
| `npm install --global` | Install every dependency specified in the manifest          |

Any other `npm` command is passed through unchanged.

After each global change, the plugin updates the manifest. With [nodenv](https://github.com/nodenv/nodenv), new binaries are available immediately.

## Settings

- `NPM_GLOBAL_DIR`: directory storing the global `package.json`. Defaults to `${XDG_CONFIG_HOME:-~/.config}/npm`.
