# Git

Shared Git settings. Name, email, and signing key are in `~/.gitconfig`.

The settings sign each commit and tag with a SSH key, see [set up the key](/.github/README.md#ssh-and-git).

## Hooks

| Hook                                         | Runs in          | Stops                                                                  |
| -------------------------------------------- | ---------------- | ---------------------------------------------------------------------- |
| [`commit-msg`](hooks/commit-msg)             | This repository  | Commit message that breaks the [commit rules](../commitlint/config.ts) |
| [`pre-push`](hooks/pre-push)                 | This repository  | Push with script errors, unformatted files, user paths, or secrets     |
| [`check-autosquash`](hooks/check-autosquash) | All repositories | Push with `fixup!`, `squash!`, or `amend!` commits                     |
| [`check-workflows`](hooks/check-workflows)   | All repositories | Push with GitHub workflows reported by `actionlint` or `zizmor`        |
| [`check-comments`](hooks/check-comments)     | All repositories | Agent commit with code comments that the file does not already use     |
| [`audit-lockfile`](hooks/audit-lockfile)     | Selected folders | Push that adds known vulnerabilities to `pnpm-lock.yaml`               |

To enable the hooks:

```sh
git -C ~ config core.hooksPath .config/git/hooks
```

To enable `audit-lockfile`, add the folder to `~/.gitconfig` and point it to the [osv](https://osv.dev) configuration:

```ini
[includeIf "gitdir:~/Developer/<project>/"]
  path = ~/.config/git/osv.gitconfig
```

## Aliases

`git aliases` lists all aliases. The [`git-shortcuts` plugin](../zsh/plugins/git-shortcuts) makes a short shell shortcut for each one, such as `gst` for `git st`/`git status`.

> [!CAUTION]
> These aliases delete work without confirmation:
>
> - `git pristine` discards all uncommitted changes and untracked files.
> - `git sweep` deletes each local branch whose remote branch is gone.
