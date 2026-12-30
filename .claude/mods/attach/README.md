# Claude Code Attach

Claude Code mod that moves a session started from the phone or web to the background, so that you can open it in the terminal.

The server of `claude remote-control` runs these sessions. The list of `claude agents` and `claude attach` cannot open them.

## Usage

- `/attach`: opens a menu of these sessions, newest first, with a preview of the selected one.
- `/attach <session>`: attaches one session, given by its claude.ai URL, its name, or its ID. The claude.ai ID works with and without `session_`.

The title in the Claude app can differ from the name on this computer. Use the URL when the name does not match.

- In the menu, type to search. Enter attaches the selected session, and Esc closes the menu.
- The session keeps its ID and its conversation. Open it from `claude agents` or with `claude attach`.
- A session that works is refused. Try again when it stops.
- A session that waits for an answer loses the open question, so the command asks first.

A new session from the phone or web starts its first answer with the `/attach` command for that session.

## How it works

1. The mod reads `~/.claude/sessions` (or `$CLAUDE_CONFIG_DIR/sessions`) and keeps the sessions whose parent process is `claude remote-control`.
2. It stops the process of the selected session.
3. It runs `claude --bg --resume <id> --name <name>` in the folder where the session started.

The background session gets its own new entry on claude.ai.

## Limits

- Claude Code has no command that archives or deletes a claude.ai entry. The old entry stays offline in the list until you archive it. Do not open it, because that starts the old session again.
- Claude writes the first message from an instruction, so its text can differ.
- The menu needs the fullscreen layout. Mods do not run in the list of `claude agents`.
- When the server starts the session again before step 3, Claude Code resumes a copy. It does this also for a session that was in the background before. The result says so.
