# Launch agents

Jobs that macOS runs in the background. The [`launchd` plugin](../zsh/plugins/launchd) installs all of them when a shell starts.

| Agent                                                  | Runs                                   | What it does                                                                |
| ------------------------------------------------------ | -------------------------------------- | --------------------------------------------------------------------------- |
| [`ssh-add`](ssh-add.plist)                             | At login                               | Loads the SSH key `~/.ssh/id_ed25519` with its passphrase from the Keychain |
| [`claude-remote-control`](claude-remote-control.plist) | At login, and again each time it stops | Lets you control Claude Code on this Mac from another device                |
| [`claude-jobs-prune`](claude-jobs-prune.plist)         | Each day at 13:00                      | Deletes leftover Claude Code job folders after 7 days                       |

To turn an agent off, change `<false/>` to `<true/>` below the `Disabled` key of its plist, then open a new shell.

Errors go to `~/Library/Logs/<agent>.log`.
