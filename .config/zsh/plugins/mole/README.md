# mole plugin

Wraps the [`mole`](https://mole.fit) commands to clean stale Docker data and to select all personal data of the apps to uninstall. It also completes the app names.

To use it, add `mole` to the plugins array in your zshrc file:

```zsh
plugins=(... mole)
```

## Usage

| Command                      | Description                                         |
| ---------------------------- | --------------------------------------------------- |
| `mole clean`                 | Run the Mole cleanup, then remove old Docker images |
| `mole clean --docker`        | Remove only old Docker images and build cache       |
| `mole uninstall`             | Start with all personal data selected               |
| `mole uninstall --keep-data` | Start with no personal data selected                |

`mo` is an alias of `mole`. To run Mole without the plugin, use `command mole`.

### Docker

The plugin works with the active Docker context, such as [OrbStack](https://orbstack.dev) or Docker Desktop, and only when its engine runs on this Mac: it never removes images from a remote engine.

Docker must be running. If OrbStack is stopped, the plugin starts it, so that Mole can also prune the Docker build cache. It stops OrbStack again at the end. It does not start other engines.

With `--docker`, the plugin does the Docker part of the Mole cleanup itself. It removes the build cache that was not used for 7 days. It also removes the dangling images, which have no tag and are not used by a container.

It removes the tagged images that were downloaded or built more than `MOLE_DOCKER_IMAGE_AGE_DAYS` days ago and that no container uses, including stopped containers. It never removes containers or volumes. If the Mole cleanup fails or is cancelled, the plugin removes nothing.

Docker can return the space to macOS with a delay, so the plugin waits up to 40 seconds before it prints the free space.

With `--dry-run`, `-n`, or `MOLE_DRY_RUN=1`, the plugin only lists what it can remove. The sum can be higher than the real space, because images can share layers.

Any other command or option, such as `mo clean --external`, and the interactive menu of `mo` are passed through unchanged.

### Personal data

The plugin adds the `--with-data` option of Mole to `mole uninstall`. Mole still shows the files before it removes them, and `D` changes the selection. Browser profiles, app group containers, and some virtual machine and game libraries always start as not selected.

To use the default selection of Mole, run `command mole uninstall`. The uninstall entry in the interactive menu of `mo` also uses it.

## Completions

If the Mole completions are installed, the plugin adds `--docker` to them. It also fixes the other options, which Mole 1.78.0 does not complete.

`mole uninstall` completes its options and the names of the apps in `/Applications` and `~/Applications`. The commands without completions no longer suggest the list of commands.

## Settings

- `MOLE_DOCKER_IMAGE_AGE_DAYS`: minimum age in days of the images to remove. Defaults to `30`.
