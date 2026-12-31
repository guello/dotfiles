# Claude Code Timestamps

Claude Code mod that shows the time of each message and each reply. The time shows for each message, only for the message below the pointer, or in two formats: one for each message and one below the pointer. It is at the right, in the empty row above the message, so the transcript does not become longer.

```text
                                               12 minutes ago
❯ Say hi, then run the tests.
                                               11 minutes ago
⏺ Hi! All 12 tests pass.
```

The mod also shows the times of a session that you resume. It reads them from the transcript file with `perl`.

## Options

Set each option in `/config`, or under `pluginConfigs` in `~/.claude/settings.json`.

The key is `timestamps` for an installed mod, or `timestamps@inline` for a mod loaded from a folder.

| Option                 | Values                                       | Default                |
| ---------------------- | -------------------------------------------- | ---------------------- |
| `visibility`           | `on`, `hover`, `both`, `off`                 | `on`                   |
| `format`               | `auto`, `full date`, `time`, `iso`, `custom` | `auto`                 |
| `format_pattern`       | A pattern                                    | `%a %b %-d, %-I:%M %p` |
| `hover_format`         | The values of `format`                       | `full date`            |
| `hover_format_pattern` | A pattern                                    | `%a %b %-d, %-I:%M %p` |

`/config` shows only the options that have an effect. The two hover options show only for `both`, and a pattern shows only for the `custom` format.

`visibility` sets when the time shows:

- `on`: for each message.
- `hover`: only for the message below the pointer.
- `both`: for each message in `format`, and in `hover_format` for the message below the pointer. The default formats are almost the same as in claude.ai.
- `off`: never.

### Formats

| Format      | Example                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| `auto`      | `just now`, `12 minutes ago`, `9:05 AM`, `yesterday at 11:50 PM`, `Sunday at 9:05 AM`, then `Dec 18` |
| `full date` | `12/18/2026, 11:14:25 AM`                                                                            |
| `time`      | `2:30 PM`. For a different day, the mod adds the date, such as `Dec 18, 11:14 AM`                    |
| `iso`       | `2026-12-18 11:14`                                                                                   |
| `custom`    | The text of your pattern, such as `Fri Dec 18, 11:14 AM`                                             |

For a different year, `auto` and `time` also show the year. The mod updates `auto` and `time` each 30 seconds.

### Patterns

A pattern uses the codes of [`strftime`](https://pubs.opengroup.org/onlinepubs/9799919799/functions/strftime.html), the same as the `date` command. To do a check of a pattern, run `date "+%a %b %-d, %-I:%M %p"`.

- A `-` after the `%` removes the first zero: `%-d` gives `3`, not `03`.
- The names of days and months use your system language.
- The mod does not know the week and century codes (`%C`, `%g`, `%G`, `%U`, `%V`, `%W`). It shows them as you wrote them.

## Limitations

- The mod draws in the terminal only.
- The pointer works only in the fullscreen interface (`"tui": "fullscreen"`). In the other interface, `hover` shows no times and `both` shows only `format`.
- In the detailed transcript (`ctrl+o`), Claude Code shows its own time above each reply, so the mod shows only the times of your messages.
- With `--verbose`, replies show no time.
- After you start a session with `--fork-session`, the old messages can show no time until you send a message.
- After you resume a session, the messages of its old subagents show no time.
