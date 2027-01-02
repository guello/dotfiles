# AI agents

One set of instructions, rules, skills, and hooks for [Claude Code](../.claude) and [Pi](../.pi). Both read the same files, so you make each change one time.

## How the tools read this folder

| Part                      | Claude Code                                      | Pi                                              |
| ------------------------- | ------------------------------------------------ | ----------------------------------------------- |
| [Instructions](AGENTS.md) | [`CLAUDE.md`](../.claude/CLAUDE.md) imports them | [`AGENTS.md`](../.pi/agent/AGENTS.md) is a link |
| [Skills](skills)          | [`.claude/skills`](../.claude/skills) is a link  | Directly                                        |
| [Hooks](hooks)            | [`settings.json`](../.claude/settings.json)      | [Extensions](../.pi/agent/extensions)           |
| Permissions               | [`settings.json`](../.claude/settings.json)      | The same lists, through the extensions          |

## How the tools work together

- Claude Code leads. With the [`claude-pi`](skills/claude-pi) skill it runs other models through Pi, such as those of GitHub Copilot and OpenRouter, and gets each result back. Pi picks the model and the effort by the task and the quota.
- The same skill sends messages between the open sessions of both, shows the quota of each service, and stops paid models at a monthly limit.
- The [`pi`](../.claude/mods/pi) mod runs Pi in the native background sessions and subagents of Claude. Start a session with `/pi <task>`, and find all of them in `claude agents`. It is only the interface: without it, the skill still connects both. To use Pi alone, run `pi`.
- The [`session-history`](skills/session-history) skill reads the past sessions of both.
- Sessions of both get their name from the same hook and use the same memory.

## What is inside

- **[AGENTS.md](AGENTS.md)**: the instructions that load in each session. Its last table tells the agent which rule to read for each type of work.
- **[rules](rules)**: the preferences for one type of work, such as TypeScript or design. The rules in [rules/dotfiles](rules/dotfiles) apply only to this repository.
- **[skills](skills)**: workflows that you start by name, such as `/docs`, or that the agent starts when the task matches.
- **[hooks](hooks)**: scripts that run before or after an agent action. The memory hook is in its skill, [`sync.sh`](skills/agent-memory/scripts/sync.sh).
- **[tests](tests)**: the checks of this setup.

Git ignores `plans/` and the private repository `memory/`, the notes of the agents.

## Skills

| Skill                                       | What it does                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| [`agent-config`](skills/agent-config)       | Sets up, audits, and repairs this setup, and decides what to adopt      |
| [`agent-memory`](skills/agent-memory)       | Cleans the agent memory and syncs it with a private Git repository      |
| [`ask-me`](skills/ask-me)                   | Questions an idea until one clear outcome is left                       |
| [`claude-pi`](skills/claude-pi)             | Runs other models through Pi, and connects its sessions with Claude     |
| [`commit`](skills/commit)                   | Splits changes into commits, asks about each one, and folds fixes       |
| [`docs`](skills/docs)                       | Writes and audits docs for people                                       |
| [`find-root-cause`](skills/find-root-cause) | Proves the cause of a bug before the fix                                |
| [`notes`](skills/notes)                     | Saves and finds notes, prompts, references, and tasks                   |
| [`session-history`](skills/session-history) | Searches and reads past sessions                                        |
| [`social-reader`](skills/social-reader)     | Reads posts and discussions on sites such as X, Hacker News, and GitHub |

Git does not track skills from other authors. [`.skill-lock.json`](.skill-lock.json) lists their sources and commits.

## Hooks

| Hook                                                         | What it does                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| [`check-writing.sh`](hooks/check-writing.sh)                 | Blocks dashes, home paths, new code comments, and prose that breaks the writing rules |
| [`check-new-test.sh`](hooks/check-new-test.sh)               | Stops a new test one time, to make sure that it is necessary                          |
| [`check-package-manager.sh`](hooks/check-package-manager.sh) | Blocks a package manager that does not match the lockfile                             |
| [`check-subagent-model.sh`](hooks/check-subagent-model.sh)   | Blocks a general Claude subagent that names no model                                  |
| [`check-context-budgets.sh`](hooks/check-context-budgets.sh) | Reports an agent file that is too long. Docs for people have no limit                 |
| [`format-edited-file.sh`](hooks/format-edited-file.sh)       | Runs the formatter of the project on each edited file                                 |
| [`check-question.sh`](hooks/check-question.sh)               | Makes the agent ask with the question tool, not at the end of a message               |
| [`check-commit-question.sh`](hooks/check-commit-question.sh) | Makes the agent load the `commit` skill before it asks about a commit                 |
| [`name-session.sh`](hooks/name-session.sh)                   | Gives each session a short name                                                       |

## Tests

Run the hook tests after you change a hook:

```sh
python3 ~/.agents/hooks/tests/run.py
```

Run the smoke test after you update a tool. It starts each installed agent on a low-cost model:

```sh
python3 ~/.agents/tests/smoke.py
```
