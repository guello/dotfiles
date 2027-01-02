# Claude Code

Settings, subagents, commands, and mods for [Claude Code](https://code.claude.com/docs). The shared instructions, skills, and hooks are in [`.agents`](../.agents).

> [!WARNING]
> `settings.json` starts each session in auto mode, where most actions run without a question to you. Read it before you copy it.

## What is inside

- **[CLAUDE.md](CLAUDE.md)**: imports the shared instructions and adds the lines that only Claude Code needs.
- **[settings.json](settings.json)**: the models, permissions, hooks, and plugins.
- **[keybindings.json](keybindings.json)**: the custom key bindings.
- **[agents](agents)**: two subagents that only read, one to explore code and one to review changes, and one that runs Pi.
- **[skills](skills)**: a link to the shared skills.

Git ignores all other files here, such as sessions, history, and logins. To track a new file, add it to [`.gitignore`](.gitignore).

## Commands

- [`/deploy-artifact [page] [to <address>]`](commands/deploy-artifact.md): puts an artifact or a local page online on Cloudflare, after an approval.
- [`/dispatch [model] [effort] <task>`](commands/dispatch.md): starts a separate background session for a task.
- [`/spawn [model] [effort] <task>`](commands/spawn.md): starts a subagent in the current session for a task.

## Mods

A mod extends Claude Code with code. `CLAUDE_CODE_PLUGIN_DIRS` in `settings.json` loads each mod in [`mods`](mods) in every session.

| Mod                                           | What it does                                                                     |
| --------------------------------------------- | -------------------------------------------------------------------------------- |
| [`artifact-controls`](mods/artifact-controls) | Adds a draggable control that switches the variants of an artifact               |
| [`attach`](mods/attach)                       | Moves a session started from the phone or web to the background                  |
| [`checklist`](mods/checklist)                 | Publishes checklist pages on claude.ai and keeps them in sync                    |
| [`delete`](mods/delete)                       | Deletes a session and its local data by ID or name                               |
| [`mentions`](mods/mentions)                   | Mentions sessions, artifacts, and your own folders, such as `@note:todo`         |
| [`pi`](mods/pi)                               | Runs Pi in background sessions and subagents. Adds `/pi <task>` and `/π <task>`  |
| [`shell`](mods/shell)                         | Runs a command with `/sh` or `!!` and shows the output to you only               |
| [`statusline`](mods/statusline)               | Shows the Git state, model, context, and rate limits below the prompt            |
| [`timestamps`](mods/timestamps)               | Shows the time of each message and reply, always, on hover, or both              |
| [`typescript-lsp`](mods/typescript-lsp)       | Starts the TypeScript language server with the TypeScript version of the project |
| [`web`](mods/web)                             | Opens the current session on claude.ai                                           |
