# Dotfiles repository

These rules apply only when `$HOME` is the active repository. Treat every file under `~` as potentially tracked and preserve unrelated work.

## Portability

- Every tracked file must work on a fresh machine: use `$HOME`, `~`, `$HOMEBREW_PREFIX`, `$XDG_*`, or a repository-relative path.
- Never write a user path, hostname, serial, personal email, or other machine identity into a tracked file; identity stays in its ignored owners.
- The `/opt/homebrew` and `/usr/local` PATH pair is the only approved machine-location exception, because bootstrap runs before `$HOMEBREW_PREFIX` exists.
- Standard system paths such as `/bin/sh`, `/etc`, `/Users/Shared`, and `/usr/bin/env` are portable; any other exception requires explicit approval.
- The writing hook and `pre-push` reject committed user paths; the managed-file hook blocks edits through linked or generated routes.
- Outside `$HOME`, the writing hook also rejects `~`-anchored references to the agent tree or `~/Developer`, so a project file never depends on these dotfiles.

## Tracking

- `.gitignore` is an allowlist that starts with `/*`; add a matching `!` rule with every new tracked path.
- For a path in `.claude`, `.codex`, or `.pi/agent`, add the rule to the `.gitignore` of that folder. A root rule has no effect there.
- Keep the root `/*` line of each of these folders: it hides private files when the folder has no `.gitignore`.
- Track a machine file with fixed content in place, never generated or linked: `.hushlogin` and `.CFUserTextEncoding`.
- Plain-text files under `~/Library` follow the same rule: `KeyBindings/DefaultKeyBinding.dict` and the launch agents.
- Keep VS Code user configuration in `.vscode/user`; `Library/Application Support/Code/User` is a relative symlink to it.

## Commit convention

- Read the allowed types and their scopes in `.config/commitlint/config.ts` before you write a commit message, and never use another type, such as `feat` or `fix`.
- Choose the type from the changed path, and add the scope when one names the tool or the part that changed.
- Write the header in lower case, also names such as `vscode` and `readme`. Only text in backticks keeps its case.
- Use `agents` for shared agent configuration and a tool scope only for that tool's native, non-shared configuration.
- Use `brew` for `.config/homebrew`, and `shell` for all Zsh and Bash files, also the startup files in the root.
- Use `config` for every other path in `.config`, with the folder name as the scope: Git hooks are `config(git)`, and commit rules are `config(commitlint)`.
- Stage a new `.config` folder before you commit it, because the `config` scopes come from the tracked folders.
- Use `ci` for the workflows, their scripts, and Dependabot in `.github`.
- Use `docs` only when a commit changes nothing but docs for people. Agent instructions such as `AGENTS.md` are `agents`.
- Use `chore` for the other repository-wide files, such as `.gitignore`, `.editorconfig`, the formatter, and issue templates.
- Keep the type list in `.github/ISSUE_TEMPLATE/agent_task.yml` equal to the types in `.config/commitlint/config.ts`.
