# Set up the store

Do these steps only for the parts that are missing. Ask before each step that creates a repository, changes a settings file, or moves notes.

Without the store, memory still works as plain folders on one machine. The store adds history, an undo for deletions, and sync between machines.

## Tools

- `git` and `jq` are necessary. `betterleaks` scans each changed note for secrets before its commit. Without it, no new change is committed.
- When one is missing, give the install command, such as `brew install betterleaks`. Never install it yourself.

## Store

The store is `$AGENTS_MEMORY_DIR`, else `~/.agents/memory`.

1. Ask whether the user has a memory repository. With one, ask for its address.
2. Prove that it is private, such as with `gh repo view <owner>/<name> --json isPrivate`, else ask the user to confirm it. Stop when it is public. Then clone it into the store folder.
3. With none, offer to create one. It must be private, because notes hold personal facts and facts about clients.
4. With `gh`, run `gh repo create <owner>/<name> --private` after the user accepts the owner and the name. Without `gh`, ask the user to create it and to give its address.
5. Clone the new repository into the store folder. Write `.gitattributes` with `*.md merge=union`, so that two machines can add index lines at the same time.
6. When the store folder is inside another Git repository, make sure that this repository ignores it. `sync.sh` refuses the store if not.
7. When the store folder exists and is not a clone, stop and ask. Never delete or overwrite it.

## Hooks

Each tool must run `sync.sh start` at the start of a session and `sync.sh end` at its end.

- Claude Code: add these entries to `hooks` in `~/.claude/settings.json`, and keep the entries that exist. Write the real path of this skill, with `$HOME` for the home folder.
- Pi has no hook settings. An extension must run the script at `session_start` and `session_shutdown`. When there is none, report it.

```json
{
  "SessionStart": [
    { "hooks": [{ "type": "command", "command": "$HOME/.agents/skills/agent-memory/scripts/sync.sh start", "timeout": 5 }] }
  ],
  "SessionEnd": [
    { "hooks": [{ "type": "command", "command": "$HOME/.agents/skills/agent-memory/scripts/sync.sh end" }] }
  ]
}
```

## Link and verify

1. Run `sh <skill-dir>/scripts/sync.sh link` in the project. It moves the notes of the project into the store, and keeps both files when two names clash.
2. Run `sh <skill-dir>/scripts/sync.sh sync`, then `sh <skill-dir>/scripts/sync.sh status`. Setup is complete when `status` exits 0 and shows a sync of this minute.
3. Say that each other project links itself at its next session.

The file `.host` in a project folder holds the Git host of the project. A clone with the same owner and name from another host gets no memory. When a project moves to another host, delete this file.
