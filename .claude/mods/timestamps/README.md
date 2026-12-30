# Claude Code Timestamps

Claude Code mod that shows the time of each message and each reply. The time shows always, or only when you hold the pointer over a message. It is at the right, in the empty row above the message, so the transcript does not become longer.

```text
                                                      2:30 PM
❯ Say hi, then run the tests.
                                                      2:31 PM
⏺ Hi! All 12 tests pass.
```

The mod also shows the times of a session that you resume. It reads them from the transcript file with `perl`.

## Options

Set each option in `/config`, or under `pluginConfigs` in `~/.claude/settings.json`.

The key is `timestamps` for an installed mod, or `timestamps@inline` for a mod loaded from a folder.

| Option       | Values                      | Default  |
| ------------ | --------------------------- | -------- |
| `visibility` | `always`, `hover`           | `always` |
| `format`     | `relative`, `short`, `full` | `short`  |

`visibility` sets when the time shows:

- `always`: for each message.
- `hover`: only for the message below the pointer.

`format` sets how the time shows:

- `relative`: `just now`, `5 minutes ago`, `1 hour ago`. The mod updates the text each 30 seconds.
- `short`: `2:30 PM`. For a different day, the mod adds the date, such as `Dec 28 at 2:30 PM`.
- `full`: `Wednesday, December 30, 2026 at 2:30 PM`.

## Limitations

- The mod draws in the terminal only.
- The pointer works only in the fullscreen interface (`"tui": "fullscreen"`). In the other interface, `hover` shows no times.
- In the detailed transcript (`ctrl+o`), Claude Code shows its own time above each reply, so the mod shows only the times of your messages.
- With `--verbose`, replies show no time.
- After you start a session with `--fork-session`, the old messages can show no time until you send a message.
- After you resume a session, the messages of its old subagents show no time.
