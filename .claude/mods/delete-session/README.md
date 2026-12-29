# Claude Code delete-session

Claude Code mod that deletes one session and its local data, found by ID or name.

> [!CAUTION]
> You cannot undo a delete. The command removes the files directly and does not move them to the Trash.

## Usage

- `/delete <name>`: deletes the session with that name, such as `/delete chrome-command-invocation`. Case does not matter.
- `/delete <session ID>`: deletes the session with that ID, or with an ID prefix of 4 characters or more.
- The name of a session is its custom title, else its agent name, else its AI title. A session with no name and no prompt is `(session)` in the menu, and the messages show the start of its ID.
- `/delete`: opens a menu of the sessions, newest first, with a preview of the selected one.

### Newest sessions

`/delete` and a space opens a list of the 5 newest sessions that have a name, above the prompt.

- The first row is selected. Down and Up move in the list. Tab or Enter writes the name of the selected row in the prompt.
- A row only fills the prompt. Enter then runs the command, which asks for confirmation.
- Esc closes the list. Enter then opens the menu, as does `/delete` and Enter without a space.
- Type a letter to search in the autocomplete of the prompt.

### Menu

- Type to search. Enter asks in the row of the selected session, and a second Enter deletes it. Any other key cancels the question.
- The menu stays open after a delete. Esc closes it, and a started delete goes on. The conversation then shows the deleted sessions, or `Delete cancelled` when you deleted nothing.
- A row shows `Working`, `Needs input`, `Idle`, or `Open` for a session that runs. The menu does not delete a session that is `Open` in another window.
- From 110 columns, the right side shows the end of the selected session, in the style of the transcript.
- Claude Code writes the name of the mod in the first row of a menu that fills the window. A mod cannot change that row.
- When you hold Enter down, the menu deletes nothing.
- The menu starts with the sessions of the current project and its worktrees. Ctrl+A shows all projects, and Ctrl+B only the current branch.
- The menu needs the fullscreen layout. In the classic layout, a list above the prompt shows the 9 newest sessions that have a name.

### From the agent view

Mods do not run in the list of `claude agents`. To delete from there:

- Open a session with Enter, run `/delete`, and go back to the list with ←.
- Ctrl+X twice stops the selected session and removes its row. Claude Code keeps the conversation, and discards uncommitted changes in the worktree of the session.

### Questions

When up to 9 sessions match, a list asks which one to delete. When more sessions match, the command lists their IDs and deletes nothing.

With a name or an ID, the command asks for confirmation above the prompt. Press 1 to delete, and 2 or Esc to cancel.

## What it deletes

[`delete.sh`](delete.sh) deletes the data.

The paths are relative to `~/.claude`, or to `$CLAUDE_CONFIG_DIR` when it is set.

- The transcript `projects/<project>/<id>.jsonl` and its folder, with subagent transcripts and tool results.
- `file-history/<id>`, `session-env/<id>`, `tasks/<id>`, `uploads/<id>`, `debug/<id>.txt`, and `todos/<id>-*`.
- The Pi conversations of the session and of its subagents, `~/.pi/agent/sessions/<folder>/*_<id>*.jsonl`.
- The state files of the security plugin, `security/security_warnings_state_<id>.*`.
- The lines of the session in `history.jsonl`, and its row in `$XDG_STATE_HOME/name-session/index.tsv`.
- The records in `sessions/` that a stopped process of the session left.
- For a background session, `jobs/<job id>`. First the command runs `claude stop` when the session runs, then `claude rm`.
- When `claude rm` refuses, for example for unpushed worktree commits, no file of the list is deleted. A session that the command stopped stays stopped.
- `claude rm` decides if the worktree of a session goes. It keeps some worktrees and still removes the session, so check `git worktree list` when a session had its own worktree.

## Limits

- The command refuses the current session and a session that is open in another interactive process.
- The command needs ripgrep (`brew install ripgrep`), also to find a session by ID.
- The menu, the list of the newest sessions, and the autocomplete work on macOS only.
- It keeps references in `~/.claude.json`, its backups, `paste-cache`, plans, and the Remote Control copy on claude.ai.
- It keeps the mods that the session wrote in `dev-mods/<id>`.
- It reads the file layout of Claude Code 2.1.358. A change of that layout can leave data behind without an error.
