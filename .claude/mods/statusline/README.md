# Claude Code Status Line

Claude Code mod that draws a multi-line status line under the prompt. It shows:

- The repository and branch, with links to the remote. The logo of GitHub, GitLab, or Bitbucket comes first and needs a [Nerd Font](https://www.nerdfonts.com).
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

`/config` hides each option that has no effect, such as `burn_rate` when `usage` is off. A hidden option keeps its value.

The key is `statusline` for an installed mod, or `statusline@inline` for a mod loaded from a folder.

The rows keep a fixed order: git, model, context bar, 5-hour usage, weekly usage. A row with no segment left does not show.

| Option              | Values                                                           | Default      |
| ------------------- | ---------------------------------------------------------------- | ------------ |
| `theme`             | `color`, `mono`                                                  | `color`      |
| `bar_style`         | `solid`, `dots`, `braille`, `gradient`, `pacman`, `pacman-trail` | `solid`      |
| `git`               | `true`, `false`                                                  | `true`       |
| `git_diff`          | `true`, `false`                                                  | `true`       |
| `git_repo`          | `owner/repo`, `name`, `off`                                      | `owner/repo` |
| `git_repo_icon`     | `true`, `false`                                                  | `true`       |
| `git_repo_links`    | `true`, `false`                                                  | `true`       |
| `effort`            | `text`, `symbol`, `full`, `off`                                  | `text`       |
| `context`           | `tokens`, `bar`, `off`                                           | `tokens`     |
| `context_alert`     | `color`, `symbol`, `off`                                         | `color`      |
| `context_threshold` | `auto`, or a percent of the context window, 0 to 100             | `auto`       |
| `usage`             | `true`, `false`                                                  | `true`       |
| `burn_rate`         | `number`, `fire`, `off`                                          | `number`     |

- `theme`: `mono` uses only bold and dim text, but the alerts stay colored.
- `bar_style`: in the `mono` theme, `gradient` looks the same as `solid`. With `pacman-trail`, dots stay behind Pac-Man.
- `git_diff`: shows the number of changed files after the branch.
- `git_repo`: without a remote, the row shows the directory name. `off` hides the name, the icon, and the links, also the branch link.
- `git_repo_icon`: shows the logo of GitHub, GitLab, or Bitbucket before the repository.
- `git_repo_links`: links the icon and the repository to the remote page, and the branch to its own page. The default branch has no link.
- `effort`: `text` shows the level as a word. `symbol` shows the model picker glyph, and `full` shows both.
- `context`: `tokens` shows the token count after the model. `bar` shows a row with a bar.

Example:

```json
{
  "pluginConfigs": {
    "statusline": {
      "options": {
        "theme": "mono",
        "bar_style": "dots",
        "context_alert": "symbol"
      }
    }
  }
}
```

## Context alert

The alert starts at `context_threshold` and has three levels: yellow, orange and red.

- With `auto`, the levels start at 75, 85 and 95 percent of the window, or at 150k, 175k and 190k tokens, whichever comes first.
- With a percent, yellow starts at that value. Orange and red keep the same proportions up to 100, so `50` gives 50, 70 and 90.

`context_alert` sets how the alert shows:

- `color`: the token count takes the color of the level in every theme.
- `symbol`: `⚠` follows the token count, in the color of the level in every theme.
- `off`: nothing.

## Burn rate

A burn segment prints the used percentage of a window over its elapsed percentage. At `1.00x`, the window is used up exactly at its reset.

- While nothing is used, the value is `0.00x`.
- When a window is used up, the value is hidden until the window resets.
- A window is used up at 100 percent. When a turn fails on a rate limit, the row of the limited window shows 100 percent at once.
- The limit message names the limited window. Without a name, it is the fuller window, when that window is at 90 percent or more.
- The value is green under `0.70x`, yellow from `1.10x` and red over `1.50x`.
- Over `1.00x`, a flame follows the value, when `burn_rate` is `fire`.

## Limitations

- The status line draws in the terminal only.
- At the start, the effort level comes from `CLAUDE_CODE_EFFORT_LEVEL`, else from the `effortLevel` of the model in `modelSettings`, else from the `effortLevel` setting.
- A change to the effort setting shows at once. After each turn, the effort level is the one that the turn used.
- Fast mode has no segment, because the mod API does not expose it.
- Git changes count tracked files only, as `git diff` does: `+` staged, `~` unstaged, `-` deleted but not staged. `~` includes the files of `-`.
