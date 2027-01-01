---
name: agent-config
description: >-
  Sets up, audits, and repairs agent config: AGENTS.md, rules, skills, hooks, permissions, MCP.
  Use to change or judge that setup, or before a skill, plugin, tool, or idea from outside is adopted, installed, or updated.
argument-hint: "[doctor|review|trim] [path] [--global] | adopt <source>"
---

# Agent configuration

Set up, audit, and repair the files that steer coding agents, so that each agent loads correct, small, and safe instructions.

Never shrink context at the expense of a hard behavior.

Human-facing docs (README, CONTRIBUTING, CHANGELOG, `docs/`) are out of scope: read one only to compare facts or to find misplaced agent rules, never edit it.

## Commands

Read the file of the command before you start, and do only its steps. Match a request in plain words to the nearest command.

| Command          | Work                                                                                      | Steps                             |
| ---------------- | ----------------------------------------------------------------------------------------- | --------------------------------- |
| none             | Audit, set up what is missing, apply the clear fixes, and ask about the rest              | [audit.md](references/audit.md)   |
| `doctor`         | Audit and report, and change nothing                                                      | [audit.md](references/audit.md)   |
| `review`         | Ask the user which preferences still hold, then apply the answers                         | [review.md](references/review.md) |
| `trim`           | List the lines with the least value, then delete those that the user does not keep        | [trim.md](references/trim.md)     |
| `adopt <source>` | Judge an outside skill, plugin, tool, post, or repository, then add what the user accepts | [adopt.md](references/adopt.md)   |

- When you load this skill with no typed command and the user asked for no change, work as `doctor`. A question is not a request for a change.
- For a question about an outside source, use `adopt` and stop after its verdict.
- Before a skill is installed or updated, do the check in [skills.md](references/skills.md), also outside `adopt`.

## Scope

- With no path, the scope is the entire agentic surface of the repository.
- With a path or area, edit only there. Then run a light pass over the other files, and report the contradictions and broken routes that it finds.
- With `--global`, the scope is the user-level setup, per [Global scope](#global-scope).

## Harnesses

- Loader facts: [claude-code.md](references/harnesses/claude-code.md), [codex.md](references/harnesses/codex.md), and [pi.md](references/harnesses/pi.md).
- Read the file of each harness in use. When the installed version is newer than the checked version, trust the load proof over the file.
- For any other agentic tool that the repository configures, find the same facts in its configuration and docs, then apply the same checks.

## Operating contract

- Read and obey the effective instruction chain before acting.
- Resolve symlinks and includes. Edit the canonical source, never a generated entrypoint or alternate route.
- Preserve unrelated user changes and the repository's formatting.
- Prefer recoverable removals: delete a tracked duplicate, stale plan, or orphan only with clear ownership and replacement, else ask.
- Treat vendored or manager-owned skills as read-only. Only their manager may update their files and lock entries on request.
- Never write this skill's bundled files or any path under `~` into a repository. Record budgets as numbers.
- Ask before you change a permission, a hook, or a file that holds a secret. Print the place of a secret, never its value.

Ask for each decision that changes the architecture or that no cited evidence settles. Continue independent work while it waits.

## Global scope

- Run `check.py --user`, and `loads.py` in a new empty temporary folder, then do the steps of the command for the user-level files of each harness.
- Never open a file that can hold credentials. Report each `SKIPPED` line, and ask the user to check that file.
- Ask before each edit, because a user-level change affects every project.
- When the home folder is a repository, or a file is a link, edit the tracked source.
