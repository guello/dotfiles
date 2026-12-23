# completions plugin

Automatically creates and caches zsh completion files for CLIs with a generator command: `completion zsh`, `completion --zsh`, `completion -s zsh`, `completion`, `--completions zsh`.

To use it, add `completions` to the plugins array in your zshrc file:

```zsh
plugins=(... completions)
```

## Usage

```zsh
completions <cli> [<cli>...]              # call each cli and cache the completion files
<cli> completion zsh | completions <cli>  # cache completion text from stdin
```

The plugin stores the files in `${XDG_CACHE_HOME:-$HOME/.cache}/zsh/completions` and refreshes them after a CLI update.

## Settings

- `completions`: array of CLIs to load and cache.

Example usage:

```zsh
plugins=(
  # ...
  completions
)

completions=(
  docker
  gh
  kubectl
  pnpm
  tailscale
  terraform
)

. "$ZSH/oh-my-zsh.sh"
```
