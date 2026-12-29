# Claude Code mentions

Claude Code mod that lets a prompt mention sessions, artifacts, and items of your own folders, such as notes, projects, and plans.

## Usage

- `Run @note:prompts/product-research.md`
- `Check the session @session:review-skills-config`
- `Use the same setup as @project:www`

`@session:` and `@artifact:` are built in. [Define](#options) the others, such as `@note:` and `@project:`, in your settings.

Type `@` to see all types, then type a part of a name. Up to 8 items show in the autocomplete of the prompt. `@` and a path is still a file mention of Claude Code.

Tab takes the first row. Down and then Enter takes another row. Enter without Down sends the prompt as typed.

A row for a type writes `@type:`, so you can continue with a name. A row for an item writes its mention, such as `@project:www`. When you send the prompt, the mod gives Claude the file, path, session, or link. So a mention works only where the mod is loaded. Mentions in backticks are ignored.

### Folder items

- Before you type a name, the files changed last come first, and folders are in alphabetical order.
- Names that start with your text come first, then paths that start with it, then paths that contain it. `@` in a name does not count: `@project:guello/www` finds `@guello/www`.
- Items in an `archive` folder at the top show only when nothing else matches or when your text starts with `archive/`.
- A row writes the name, and adds the folder when two items have the same name: `@project:guello/www`. When the name has a space or a symbol other than `-`, `_`, `.`, `/`, and `@`, the row writes the full path.
- For a file inside a project, type the path, such as `@~/Developer/@guello/www/`.
- A mention that you type by hand needs the full name, such as `@note:prompts/product-research.md` or `@plan:ip-allowlist.md`. Claude Code attaches the file, also with a line range such as `@note:todo.md#L1-3`. For a folder, or when more items have that name, Claude reads the full paths in hidden lines.

### Sessions

Type a part of a name or the start of an id.

- Names and ids that start with your text come before names that only contain it. In each group, running sessions come first, then the last used.
- Running sessions show their status (`busy`, `waiting`, or `idle`), last activity, and folder.
- Ended sessions show `ended`, and Pi sessions show `pi`, with the last change of their transcript.
- A row writes the name in kebab-case. When the name is not unique, it adds the first 8 characters of the id or more, such as `@session:review-skills-2565c30e`.
- A reference that you type by hand needs the full name, or at least the first 8 characters of the id.

When you send the prompt, Claude reads one hidden line for each reference: the name, id, status, folder, and transcript. The line also tells if `SendMessage` reaches the session, or that the `claude-pi` skill reaches a Pi session. A `@session:` word that matches no session stays plain text.

For a running session, the built-in `@name` also works. It shows no ended sessions and no ids.

### Artifacts

- The rows are your own artifacts on claude.ai, last changed first, with the type if it has one, such as `Design`. Spaces and symbols do not count: `@artifact:worklog` finds `Work log`.
- A row writes the title in kebab-case, such as `@artifact:work-log`, and Claude reads the link in a hidden line. When two artifacts have the same title, the row writes a Markdown link.
- The list loads when the session starts. When it is older than a minute, the next `@artifact:` loads it again in the background.

### Paths with a second `@`

Claude Code shows no rows for a path with a second `@`, such as `@~/Developer/@guello/`. The mod adds them, one folder at a time.

## Web and iOS

A mod cannot add rows outside the terminal. The `fileSuggestion` command can: Claude Code runs it for the `@` menu of claude.ai/code in a Remote Control session, and for the `@` menu of the terminal. Add it to `~/.claude/settings.json`:

```json
{
  "fileSuggestion": {
    "type": "command",
    "command": "cd ~ && node ~/.claude/mods/mentions/scripts/suggest.ts"
  }
}
```

- `cd ~` selects the global Node.js version, not the version of the project. The command needs Node.js 24 or later.
- On the web, a row for a session or an artifact writes its name, such as `@session:review-skills-config`. The mod resolves it when you send the prompt.
- claude.ai/code shows a mention at the start of a sent message as a file card, which cannot open a session or an artifact. Write a word before the mention to keep it in the text.
- On the web, `@` alone does not show the types. Type the full type, such as `@note:`.
- In the terminal, the command adds the types, such as `@note:`, above the files. The rows for items come from the mod.
- The command replaces the file search of Claude Code. It searches the files that Git tracks or does not ignore, and their folders. Outside Git, it searches all files except hidden ones and `node_modules`.
- The command shows the artifacts that the mod last saved in `~/.claude/state/mentions-artifacts.json`.

## Options

Each option is the name of a mention, with its [aliases](#aliases) if it has any, and a pattern or a list of patterns. Add them under `pluginConfigs` in `~/.claude/settings.json`. The key is `mentions` for an installed mod, or `mentions@inline` for a mod loaded from a folder. `/config` shows only the [format](#format), because it lists only options with fixed names.

```json
{
  "pluginConfigs": {
    "mentions@inline": {
      "options": {
        "note:n": "~/Documents/Notes/**",
        "plan": ["~/.agents/plans/*.md", "~/Developer/@*/*/.agents/plans/*.md"],
        "project:p": "~/Developer/@*/*/"
      }
    }
  }
}
```

- Write each name directly in `options`. Claude Code rejects the full settings file when an option holds an object.
- A change in this file applies in new sessions. A change in `/config` applies immediately.
- `session`, `artifact`, and `format` are reserved. Use each name and alias only one time.

### Patterns

| Pattern     | Meaning                        |
| ----------- | ------------------------------ |
| `*`         | One level, or a part of a name |
| `**`        | Any depth                      |
| `*.md`      | Only files with this extension |
| A final `/` | Folders, not files             |

- A pattern starts with `~` or `/`.
- Hidden names, `node_modules`, and symbolic links are left out. Name a hidden folder in the pattern to include it.
- A search stops after 2000 folders for each pattern. A pattern such as `~/**` is too wide and can show no rows.

### Aliases

Write the aliases after the name, with a `:` before each one: `note:n` or `project:p:proj`. Then `@n:todo` finds the same rows as `@note:todo`.

`@a:` is an alias of `@artifact:`, and `@s:` is an alias of `@session:`. When you use one of these letters for a mention of your own, yours wins.

### Format

Set **Format** in `/config`, or `"format": "short"` in the options. A name or an alias works in both formats.

|                 | `full` (default)           | `short`             |
| --------------- | -------------------------- | ------------------- |
| Row for a type  | `artifact:, a:`            | `a: (artifact)`     |
| Typing `@a:`    | Changes to `@artifact:`    | Stays `@a:`         |
| Row for an item | Writes `@artifact:avatars` | Writes `@a:avatars` |

`short` uses the first alias, and a mention with no alias keeps its full name. Claude Code adds MCP resources that match the text loosely, so they can show more often with `short`.

## Sources of sessions

- Running sessions: the registry in `~/.claude/sessions` (or `$CLAUDE_CONFIG_DIR/sessions`), without the sessions of `claude -p` and the SDK.
- Ended sessions: `$XDG_STATE_HOME/name-session/index.tsv`, which the `name-session.sh` hook writes. Without this file, only running sessions show.

## Limits

- Sessions in the cloud run on another machine, so they show no mentions.
- Artifacts show only when the `claude-artifacts` server is connected, so not in `claude -p`.
- `@session:` alone can leave out an old session that you used again recently. Type a letter of its name to find it.
- Sessions on other machines and in the cloud do not show.
- An ended session or a Pi session shows only while its transcript exists.
- An ended session shows its last kebab-case name. The index does not hold other names that `/rename` sets.
- When two sessions share a name that you type by hand, Claude reads a line for each.
