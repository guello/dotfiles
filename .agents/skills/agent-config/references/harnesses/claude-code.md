# Claude Code

Checked with Claude Code 2.1.348 on 2026-12-16. Release source: `@anthropic-ai/claude-code` on npm, and `CHANGELOG.md` of `anthropics/claude-code`.

## Detect

- Command: `claude`. Repository traces: `CLAUDE.md`, `CLAUDE.local.md`, `.claude/`, and `.mcp.json`.

## Instructions

- It reads `AGENTS.md` and `.claude/AGENTS.md` only where no `CLAUDE.md`, `.claude/CLAUDE.md`, or `CLAUDE.local.md` is in the folder or above it.
- The user-level `~/.claude/CLAUDE.md`, a managed file, and `.claude/rules/` do not stop that load.
- It loads a nested `AGENTS.md` when it reads or mentions a file below it. A root `CLAUDE.md` stops these nested loads, also with `@AGENTS.md`.
- It never reads `AGENTS.override.md`, `AGENTS.local.md`, or a file in `.agents/`, except through a route or an import.

### Rules, imports, and memory

- An `@path` import loads its target once. A symlink loads under the link path, so a nested load can add the same file again.
- `.claude/rules/*.md` loads at startup, or on a `paths` match.
- The user setting "Project instructions" can change which of the two files loads. It has no effect in project settings.
- `MEMORY.md` of auto memory loads at startup: the first 200 lines or 25 KB.
- From 2.1.348, `MEMORY.md` is context, not instructions. Move a rule that must hold to an instruction file.

## Skills

- It reads skills only from `.claude/skills`, so link that folder to `../.agents/skills`.
- It cuts each listing entry at 1,536 characters, and the list gets 1% of the context window.
- After a compaction, it keeps the first 5,000 tokens of each used skill, with 25,000 tokens for all.
- `disable-model-invocation: true` hides a skill from the list.

## Configuration

- `.claude/settings.json` holds hooks and permissions. `.claude/settings.local.json` is personal and stays untracked.
- `.claude/agents/`, `.claude/commands/`, and `.claude/output-styles/` hold the native assets.
- `.mcp.json` holds the project MCP servers in `mcpServers`. The user approves each server.
- Register a hook by `"$CLAUDE_PROJECT_DIR"/.agents/hooks/<script>`.

## User level

- `~/.claude/` with `CLAUDE.md`, `rules/`, `settings.json`, `skills/`, `agents/`, and `commands/`. It reads no user-level `AGENTS.md`.
- With `CLAUDE_CONFIG_DIR` set, it reads that folder in place of `~/.claude`.
- Never open `~/.claude.json` or `.credentials.json`.

## Proof

- `scripts/loads.py --tools claude-code` reads `/context`, which calls no model. A nested file shows only from its own folder.
