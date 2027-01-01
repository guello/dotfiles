# Project scaffold

The procedure for bootstrapping agentic docs in a repository with little or no agentic surface. Loaded in Phase 3 of [audit.md](audit.md) when wiring is missing.

The target layout lives in [agentic-architecture.md](agentic-architecture.md) under "Standard project wiring"; this file owns the procedure only.

## Ground rules

- No empty structure: create a directory, symlink, or config file only when a real asset or entry lands in it, and a prescribed `.gitignore` counts.
- No `.keep` files, no `{}` settings, and no placeholder sections.
- Repository evidence first: derive every suggestion (commands, rules, hooks, skills) from manifests, configs, and history, never from a canned list.
- Self-contained output: nothing created references the user's home, dotfiles, agent tree, user-level skills, or this skill's bundled files.
- Skip a question below only when its evaluation settles the answer.
- Treat each run as attended, also a background session, unless the prompt or the environment says that nobody can answer.
- In an unattended run, do each evaluation, create nothing optional, and report each open question with its evidence.

## Questions

Work in this order:

1. Do the three evaluations in the table yourself, the skill search included.
2. State the result of each evaluation in one line. Then ask each question that is not settled, multi-select and in one batch when the tool supports it.
3. Create files only after the answers, `AGENTS.md` included, and wiring only for accepted drafts.

| Question | Evaluation                                                                                                                               | Settled only when                       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Tools    | Look for traces of each tool in the repository and its history. With none, find the installed commands, pre-select those tools, and ask. | Traces name the tools.                  |
| Skills   | Run one search each for the language, framework, test tool, and domain per [skills.md](skills.md). Offer each candidate that fits.       | Each search gave results and none fits. |
| Assets   | List the rules, hooks, and commands that the repository evidence supports. Offer each by name.                                           | The list is empty.                      |

- An open question stays open when its answer changes no file now. A default or a pre-selection is not an answer.
- State in the Tools question that `AGENTS.md` is universal and not optional, and that `.agents/` materializes when content lands in it.
- Facts that move from a README into a rule file make a new asset, so offer that file in the Assets question.
- An installed command shows what this user runs, not what the repository supports, so it never replaces the Tools question.
- After a failed search, ask the Skills question and say that the search failed.

## Actions per selection

### Always

- After the answers, create `AGENTS.md` at the root when it is missing.
- Populate only sections with real, verified content: one-line project summary, detected commands, structure, non-obvious conventions.
- Omit a section rather than write a placeholder; in an effectively empty repository, keep the file to the few facts that hold.
- Check that each detected command runs, and document a broken one as a gotcha, not as working.
- Respect the root budget in [context-budgets.md](context-budgets.md).

### Each selected tool

- Nothing by default: Claude Code, Codex, and Pi read `AGENTS.md` natively.
- Add a file in the tree of a tool only for real content. Its file in [harnesses](harnesses) must say that the tool loads it.
- When `.mcp.json`, `.codex/config.toml`, or `.pi/mcp.json` holds a server that another selected tool does not have, ask whether to add it there.
- Before you offer a server, start its command and send an `initialize` request. Report a server that gives no answer, and do not copy it.

### Claude Code

- When a parent folder holds a project `CLAUDE.md`, create a root `CLAUDE.md` with `@AGENTS.md`. The parent file stops the native load.
- For Claude-only content, follow the `CLAUDE.md` cases in "Standard project wiring" in `agentic-architecture.md`.
- `.claude/settings.json` only with real content, like a permission allowlist for the detected commands or a useful hook.

### Skills: accepted

- `.agents/skills/` plus the root `.gitignore` entry `/.agents/skills/*/`, so installed skills stay untracked.
- Track a hand-authored skill with its own `!/.agents/skills/<name>/` line after that entry.
- `.claude/skills -> ../.agents/skills` when Claude Code is selected.
- Check each accepted skill, report the verdict, then install the checked commit, all per [skills.md](skills.md). Do not install a skill with a bad verdict.
- The CLI creates and owns `skills-lock.json`; never hand-create or edit the lockfile.
- With zero accepted skills there is no lockfile until the first install.

### Assets: rules

- Draft one to three scoped rules from repository evidence: framework conventions, formatter constraints, directory contracts.
- Route each rule from one row of the `| Work | Read |` table in `AGENTS.md`, trigger first, for example `| Python files | .agents/rules/python.md |`.
- On acceptance: `.agents/rules/` with the accepted files, plus their table rows.

### Assets: hooks

- Draft hooks from repository evidence, such as format-on-edit using the repository's configured formatter.
- On acceptance: `.agents/hooks/` with the executable scripts, and no `.claude/hooks` link.
- Register each script for each selected tool: in `.claude/settings.json` by `"$CLAUDE_PROJECT_DIR"/.agents/hooks/<script>`.
- Register it in `.codex/hooks.json` only after you verify that Codex loads that file at project scope.
- Pi runs hooks only through a `.pi/extensions/` extension. Propose one only when the hook justifies that code.

### Assets: commands

- Draft slash commands wrapping the repository's non-trivial workflows.
- On acceptance: the accepted files in the commands folder of each selected tool: `.claude/commands/` or `.pi/prompts/`.
- Commands are tool-specific, so they never live in `.agents/`. For Codex, propose a skill instead.

## Conflicts

- A fat `CLAUDE.md` with no `AGENTS.md`: propose to move shared content to `AGENTS.md`, then delete `CLAUDE.md` or keep the import and Claude-only content.
- A `CLAUDE.md` that holds only `@AGENTS.md`: propose its removal when no parent folder holds a project `CLAUDE.md`.
- A `.claude/rules -> ../.agents/rules` link: propose an `AGENTS.md` table row for each unrouted rule, then the removal of the link.
- A `.claude/hooks -> ../.agents/hooks` link: propose to register each hook by its `.agents/hooks` path, then the removal of the link.
- Leave the files of a proposal untouched until it is accepted, which overrides the Always item. An unattended run only reports it.
- Independent pieces, such as the root `.gitignore` entries, may still be added.
- A whole-directory `.claude -> .agents` symlink (an older convention): leave it working; flag the difference only when it causes a concrete finding.
- Existing partial wiring: fill only the gaps the selections imply.

## After scaffolding

Run the Phase 4 verification of [audit.md](audit.md) on everything created, `loads.py` included, and report each harness that showed the new files.

Confirm with `git check-ignore` that runtime paths are ignored while tracked assets are not.
