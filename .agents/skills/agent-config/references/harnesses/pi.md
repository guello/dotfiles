# Pi

Checked with Pi 1.10.0 on 2026-12-16. Release source: `@earendil-works/pi-coding-agent` on npm, which also ships its docs in `docs/`.

## Detect

- Command: `pi`. Repository trace: `.pi/`.

## Instructions

- It reads the first of `AGENTS.override.md`, `AGENTS.md`, and `CLAUDE.md` in its agent folder, then in each folder from the working folder up.
- So it skips a `CLAUDE.md` next to `AGENTS.md`, and reads nothing below the working folder.
- These files need no trust.
- Pi-only additions go in `APPEND_SYSTEM.md`. `SYSTEM.md` replaces the default prompt.
- A trusted project `.pi/APPEND_SYSTEM.md` replaces the user file of the same name.

## Skills

- It reads `~/.agents/skills` always, and project `.agents/skills` and `.pi/skills` after the user trusts the project.
- It never reads `.claude/skills`. `disable-model-invocation: true` hides a skill from the list.

## Configuration

- `.pi/settings.json`, `.pi/extensions/`, and `.pi/prompts/` load after trust.
- MCP servers go in `.pi/mcp.json`, with the same `mcpServers` format as `.mcp.json`. It loads after trust.
- Hooks run only through an extension.

## User level

- `~/.pi/agent/` with `AGENTS.md`, `APPEND_SYSTEM.md`, `settings.json`, `mcp.json`, `skills/`, `prompts/`, and `extensions/`.
- Never open `auth.json` or `mcp-auth.json`.

## Proof

- `scripts/loads.py --tools pi` reads the system prompt through a temporary extension and calls no model.
