# Claude Code Status Line

Claude Code mod that draws a multi-line status line under the prompt. It shows:

- The repository and branch, with links to the remote.
- The changes in the working copy.
- The model and its effort level.
- The context window usage.
- The 5-hour and weekly rate-limit windows, with an optional burn rate.

```text
acme/glore fix/editor·~4
Opus 5.5 high 341.6k/1M
5-hour  ▓▓░░░░░░░░ 21% 34m 0.24x
weekly  ▓░░░░░░░░░ 7% 6d10h4m 0.84x
```

## Setup

The mod draws only when no `statusLine` command is set. With a command set, the command's output passes through unchanged.

To switch to the mod, remove the `statusLine` entry from `~/.claude/settings.json`.

## Options

Set each option in `/config`, or under `pluginConfigs` in `~/.claude/settings.json`.

The key is `statusline` for an installed mod, or `statusline@inline` for a mod loaded from a folder.

### Rows

The rows keep a fixed order: git, model, context bar, 5-hour usage, weekly usage. A row with no segment left does not show.

| Option           | Values          | Default |
| ---------------- | --------------- | ------- |
| `git`            | `true`, `false` | `true`  |
| `effort`         | `true`, `false` | `true`  |
| `context`        | `true`, `false` | `true`  |
| `usage`          | `true`, `false` | `true`  |
| `burn_rate`      | `true`, `false` | `true`  |
| `burn_rate_fire` | `true`, `false` | `true`  |

### Style

| Option                      | Values                                                           | Default   |
| --------------------------- | ---------------------------------------------------------------- | --------- |
| `theme`                     | `default`, `mono`                                                | `default` |
| `bar_style`                 | `solid`, `dots`, `braille`, `gradient`, `pacman`, `pacman-trail` | `solid`   |
| `effort_style`              | `default`, `symbol`                                              | `default` |
| `context_style`             | `inline`, `bar`                                                  | `inline`  |
| `context_warning_style`     | `default`, `color`, `icon`, `symbol`                             | `default` |
| `context_warning_threshold` | `auto`, or a percent of the context window, 0 to 100             | `auto`    |
| `usage_warning`             | `none`, `icon`, `symbol`, `message`                              | `icon`    |
| `repo_label`                | `auto`, `name`, `path`, `folder`                                 | `auto`    |
| `git_links`                 | `true`, `false`                                                  | `true`    |

Example:

```json
{
  "pluginConfigs": {
    "statusline": {
      "options": {
        "theme": "mono",
        "bar_style": "dots",
        "context_warning_style": "icon"
      }
    }
  }
}
```

## Context warning

The warning starts at `context_warning_threshold` and has three levels: yellow, orange and red.

- With `auto`, the levels start at 75, 85 and 95 percent of the window, or at 150k, 175k and 190k tokens, whichever comes first.
- With a percent, yellow starts at that value. Orange and red keep the same proportions up to 100, so `50` gives 50, 70 and 90.

`context_warning_style` sets how the warning shows:

- `default`: the token count takes the color of the level. In the `mono` theme, nothing shows.
- `color`: the token count takes the color of the level in every theme.
- `icon`: `⚠️` follows the token count, which keeps its color.
- `symbol`: `⚠` follows the token count, in the color of the level in every theme.

## Usage warning

When a rate-limit window is used up, `usage_warning` sets what follows its row:

- `none`: nothing.
- `icon`: `⚠️`.
- `symbol`: `⚠`, in the yellow of the Claude Code limit message in every theme.
- `message`: `⚠ usage limit reached`, in the same yellow.

```text
5-hour  ▓▓▓▓▓▓▓▓▓▓ 100% 3h28m ⚠️
5-hour  ▓▓▓▓▓▓▓▓▓▓ 100% 3h28m ⚠ usage limit reached
```

## Burn rate

A burn segment prints the used percentage of a window over its elapsed percentage. At `1.00x`, the window is used up exactly at its reset.

- While nothing is used, the value is `0.00x`.
- When a window is used up, the value is hidden until the window resets.
- A window is used up at 100 percent. When a turn fails on a rate limit, the row of the limited window shows 100 percent at once.
- The limit message names the limited window. Without a name, it is the fuller window, when that window is at 90 percent or more.
- The value is green under `0.70x`, yellow from `1.10x` and red over `1.50x`.
- Over `1.00x`, a flame follows the value, unless `burn_rate_fire` is `false`.

## Updates

- The model, the effort setting and the working directory update when they change.
- The context and rate-limit figures update when Claude Code measures them, and every 5 seconds.
- Git changes update every 5 seconds with one `git status` process that does not scan untracked files.
- The remote and the default branch update every 60 seconds.

## Limitations

- The status line draws in the terminal only.
- At the start, the effort level comes from `CLAUDE_CODE_EFFORT_LEVEL` or the `effortLevel` setting.
- A change to the effort setting shows at once. After each turn, the effort level is the one that the turn used.
- Fast mode has no segment, because the mod API does not expose it.
- Git changes count tracked files only, as `git diff` does: `+` staged, `~` unstaged, `-` deleted.
