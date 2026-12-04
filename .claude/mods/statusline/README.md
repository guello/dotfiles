# Claude Code Status Line

Claude Code mod that draws a multi-line status line under the prompt. It shows:

- The repository and branch, with links to the remote.
- The changes in the working copy.
- The model and its effort level.
- The context window usage.
- The 5-hour and weekly rate-limit windows, with an optional burn rate.

```text
acme/glore fix/editor·~4
Opus 5.5 high 341.6k/1M ⚠
5-hour  ▓▓░░░░░░░░ 21% 34m 0.24x
weekly  ▓░░░░░░░░░ 7% 6d10h4m
```

## Setup

The mod draws only when no `statusLine` command is set. With a command set, the command's output passes through unchanged.

To switch to the mod, remove the `statusLine` entry from `~/.claude/settings.json`.

## Options

Set each option in `/config`, or under `pluginConfigs` in `~/.claude/settings.json`.

The key is `statusline` for an installed mod, or `statusline@inline` for a mod loaded from a folder.

### Rows

The rows keep a fixed order: git, model, context bar, 5-hour usage, weekly usage. A row with no segment left does not show.

| Option                  | Values                          | Default |
| ----------------------- | ------------------------------- | ------- |
| `show_git`              | `true`, `false`                 | `true`  |
| `show_effort`           | `true`, `false`                 | `true`  |
| `show_context`          | `true`, `false`                 | `true`  |
| `show_usage`            | `true`, `false`                 | `true`  |
| `show_burn_rate`        | `true`, `false`                 | `true`  |
| `burn_rate_min_elapsed` | percent of the window, 0 to 100 | `0`     |

### Style

| Option            | Values                                           | Default   |
| ----------------- | ------------------------------------------------ | --------- |
| `theme`           | `default`, `mono`                                | `default` |
| `bar_style`       | `solid`, `dots`, `braille`, `gradient`, `pacman` | `solid`   |
| `pacman_trail`    | `true`, `false`                                  | `false`   |
| `effort_style`    | `colored`, `plain`, `symbol`                     | `colored` |
| `context_style`   | `inline`, `bar`                                  | `inline`  |
| `context_warning` | `none`, `color`, `icon`, `both`                  | `none`    |
| `repo_label`      | `auto`, `name`, `path`, `folder`                 | `auto`    |
| `git_links`       | `true`, `false`                                  | `true`    |

### Colors

Each color option takes one of these values:

- A hex color: `#rrggbb` or `#rgb`.
- An ANSI name, such as `red`, `bright-blue` or `gray`.
- A 256-color index, such as `208`.

An empty value keeps the theme color. A color that you set also applies in the `mono` theme.

| Option          | Colors                                                   |
| --------------- | -------------------------------------------------------- |
| `logo_color`    | The remote host logo.                                    |
| `repo_color`    | The repository label.                                    |
| `branch_color`  | The branch name.                                         |
| `model_color`   | The model name, which stays bold.                        |
| `effort_color`  | The effort level, for every level.                       |
| `context_color` | The token count, while no context warning tints it.      |
| `bar_color`     | The bar fill. The `gradient` style keeps its own colors. |

Example:

```json
{
  "pluginConfigs": {
    "statusline": {
      "options": {
        "theme": "mono",
        "bar_style": "gradient",
        "context_warning": "icon",
        "model_color": "#d77757"
      }
    }
  }
}
```

## Burn rate

A burn segment prints the used percentage of a window over its elapsed percentage. At `1.00x`, the window is used up exactly at its reset.

- While nothing is used, the value is `0.00x`.
- Until `burn_rate_min_elapsed` percent of the window has elapsed, the value is hidden. The default 0 shows it from the reset.
- The value is green under `0.70x`, yellow from `1.10x` and red over `1.50x`.
- Over `1.00x`, a flame follows the value.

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
