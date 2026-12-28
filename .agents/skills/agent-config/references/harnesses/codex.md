# Codex

Checked with Codex 0.175.0 on 2026-12-16. Release source: `@openai/codex` on npm, and the releases of `openai/codex`.

## Detect

- Command: `codex`. Repository traces: `.codex/` and `AGENTS.override.md`.

## Instructions

- From the Git root to the working folder, it reads one file per folder, `AGENTS.override.md` else `AGENTS.md`, up to 32 KiB in total.
- It reads a name from `project_doc_fallback_filenames` only where `AGENTS.md` is missing, so it skips a `CLAUDE.md` next to `AGENTS.md`.
- A nested `AGENTS.md` loads only when the working folder is in its folder.
- Codex-only additions go in `developer_instructions` of a user, system (`/etc/codex/config.toml`), or trusted project `config.toml`.

## Skills

- It reads skills from `.agents/skills` in each folder up to the repository root, and from `~/.agents/skills`. It follows symlinks.
- The skill list gets 2% of the context window, or 8,000 characters for an unknown window.
- `allow_implicit_invocation: false` in `agents/openai.yaml` of a skill hides it from the list.

## Configuration

- A project `.codex/config.toml` and `.codex/hooks.json` load only after the user trusts the project.
- MCP servers go in `config.toml`, in one `[mcp_servers.<name>]` table each. Codex does not read `.mcp.json`.
- `.codex/agents/*.toml` and `.codex/rules/` hold the native assets.
- `Edit` and `Write` hook matchers select `apply_patch`, which sends patch text, not a `file_path`.
- A new or changed hook runs only after the user trusts it with `/hooks`.

## User level

- `~/.codex/` with `AGENTS.md`, `hooks.json`, and `config.toml`. With `CODEX_HOME` set, it reads that folder instead.
- Never open `~/.codex/auth.json`. Ask before you read `~/.codex/config.toml`, because it can hold keys.

## Proof

- `scripts/loads.py --tools codex` reads `codex debug prompt-input`, which prints the prompt and calls no model.
