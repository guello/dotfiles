# Claude Code session-ref

Claude Code mod that lets a prompt refer to another session with `#name` or `#id`.

## Usage

- `Check the session #review-skills-config`
- `Pass this info to #docs-skill-rework`

Type `#` and a part of a name or the start of an id. Up to 8 sessions show in the autocomplete of the prompt.

- Tab takes the first row. Down and then Enter takes another row. Enter without Down sends the prompt as typed.
- Running sessions come first, with their status and folder. Ended sessions and Pi sessions show their date.
- A session gets the first 8 characters of its id when its name has a space or is not unique.

When you send the prompt, Claude reads one hidden line for each reference: the name, id, status, folder, and transcript. The line also tells if `SendMessage` reaches the session. A `#` word that matches no session stays plain text.

For a running session, the built-in `@name` also works. It shows no ended sessions and no ids.

## Sources

- Running sessions: the registry in `~/.claude/sessions` (or `$CLAUDE_CONFIG_DIR/sessions`), without the sessions of `claude -p` and the SDK.
- Ended sessions: `$XDG_STATE_HOME/name-session/index.tsv`, which the `name-session.sh` hook writes. Without this file, only running sessions show.

## Limits

- Sessions on other machines, in the cloud, and from opencode do not show.
- An ended session shows its last kebab-case name. The index does not hold other names that `/rename` sets.
- When two sessions share a name that you type by hand, Claude reads a line for each.
