# Agent configuration

Applies only in the `$HOME` repository.

## Quality bar

- Before you add or propose a line, hook, check, or test, prove the problem on the live setup with an observed failure or an eval. With no proof, add nothing.
- When the user asks for a line, run its eval first and show the result. Then the user decides.
- Run evals only for a new line or when the user asks, per `agent-config/references/behavior-evals.md`.
- An addition must make its failed eval pass. At each new model, run the file with no instructions and delete the lines that it now passes.
- When that eval fails, prefer a check to a line: when a hook, lint rule, type, or test can catch the mistake, add the check and delete the prose.
- Delete the tests of a deleted thing in the same change.
- After a hook change, run `.agents/hooks/tests/run.py`. Fix a budget breach that `check-context-budgets.sh` reports before the next step.
- After a tool update, run `.agents/tests/smoke.py`.
- Write instructions with the STE sentence rules and the most exact word, one directive per line. `-ing` forms and phrasal verbs are permitted.

## Budget conflicts

- Delete a line with no question when each of its criteria passes with no instructions 3 of 3 times on each model that writes. A line that a check enforces can also go.
- Never delete a line on the `leak` class. Delete the eval of a deleted line too. Quote each deleted line and its eval prompt in the report.
- Never delete a `safety` line on that evidence. Ask.
- When a line with a proven gain does not fit under a cap, put it in a scoped rule that the task loads. Else swap it for a line that can be deleted.

## Sources and loader routes

- Edit shared `.agents` sources. Never edit through a link or copy shared instructions into a provider tree.
- Never list `.agents/AGENTS.md` in `claudeMdExcludes`: the exclude also drops the import in `.claude/CLAUDE.md`.
- Give each rule its own row in the `.agents/AGENTS.md` routing table. Name each reference in the rule that uses it.
- The user works with Claude, which starts Pi for other models through the `claude-pi` skill. Verify each change in both.
- Local skills are portable, so they also support Codex where it applies. The setup itself has no Codex files.

## Tool assets and configuration

- Each tool reads `.agents/skills`, Claude through the `.claude/skills` link.
- A Claude-only skill becomes a mod in `.claude/mods`.
- Keep native assets in `.claude/{agents,commands,mods}` and `.pi/agent`. Pi stays a minimal tool for the terminal.
- Track Pi defaults in `.pi/agent/settings.json` and extensions in `.pi/agent/extensions`. Ignore state.

## Hooks

- `.agents/hooks` holds agent hooks, not Git hooks.
- Register a shared tool hook in `.claude/settings.json` and in `HOOKS` of `.pi/agent/lib/guards.ts`.
- The Pi guards take their ask rules and their secret-read rules from `permissions` in `.claude/settings.json`. Change the lists there. A shell command that names a file on the secret-read list asks first.
- To turn on the STE checks in a repository, add an `includeIf` entry in `~/.gitconfig` that loads `.config/git/ste.gitconfig`.
- To let agents commit code comments in a repository, set `agents.comments` to `true` in its Git config.
- The statusline is the `statusline` mod in `.claude/mods`.

## External skills

- External skills are untracked global installs. `.agents/.skill-lock.json` lists their sources and commits.
- Never hand-edit their files or lock entries.

## Skills and subagents

- Skills in `~` are stack-agnostic or user-invoked only. Install a stack-specific skill in its project.
- Local skills are allowlisted in `.agents/.gitignore` and tracked. To retire one, drop it from the allowlist.
- Never name an untracked local skill in a tracked file, commit or PR text, or memory.
- A local skill needs only tools that ship with the OS, never installs a tool, and depends on no other skill, rule, or state folder.
- `agent-memory` is the exception: it owns the store `~/.agents/memory` and the sync hook `scripts/sync.sh`.
- When an optional tool is missing, a skill returns what it can and prints one install command. A network check never needs local DNS.
- Keep native subagents narrow and read-only by default.
