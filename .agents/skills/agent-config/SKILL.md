---
name: agent-config
description: >-
  Sets up, audits, and repairs agent config: AGENTS.md, rules, skills, hooks, permissions, MCP.
  Judges what to adopt from an outside post, tool, repo, skill, or plugin.
  Use for /agent-config, agentic-file reviews, or before a skill install or update.
argument-hint: "[path | user | skill <source> | adopt <source>] [--check | --ask | --trim]"
---

# Agent configuration

Set up, audit, and repair the files that steer coding agents, so that each agent loads correct, small, and safe instructions.

Never shrink context at the expense of a hard behavior.

Human-facing docs (README, CONTRIBUTING, CHANGELOG, `docs/`) are out of scope: read one only to compare facts or to find misplaced agent rules, never edit it.

## Harnesses

- Loader facts: [claude-code.md](references/harnesses/claude-code.md), [codex.md](references/harnesses/codex.md), and [pi.md](references/harnesses/pi.md).
- Read the file of each harness in use. When the installed version is newer than the checked version, trust the load proof over the file.
- For any other agentic tool that the repository configures, find the same facts in its configuration and docs, then apply the same checks.

## Arguments

- With no argument, inspect the entire agentic surface of the repository.
- With a path or area, lead there, then run a light whole-surface pass so that global routes and contradictions stay visible.
- With `user`, inspect the user-level setup per [User scope](#user-scope).
- With `skill <path | owner/repo> [name]`, do only the check in [skills.md](references/skills.md).
- With `adopt <url | owner/repo | path>`, or a request to evaluate or integrate an outside idea, do only the steps in [adopt.md](references/adopt.md).
- With `--ask`, or a request to confirm that the preferences still hold, do only the steps in [confirm.md](references/confirm.md) for the same scope.
- With `--trim`, or a request to make the instructions shorter, do only the steps in [trim.md](references/trim.md) for the same scope.
- With `--check`, audit and report only: never edit, remove, install, update, or regenerate.

## Operating contract

- Read and obey the effective instruction chain before acting.
- Resolve symlinks and includes. Edit the canonical source, never a generated entrypoint or alternate route.
- Preserve unrelated user changes and the repository's formatting.
- Prefer recoverable removals: delete a tracked duplicate, stale plan, or orphan only with clear ownership and replacement, else ask.
- Treat vendored or manager-owned skills as read-only. Only their manager may update their files and lock entries on request.
- Never write this skill's bundled files or any path under `~` into a repository. Record budgets as numbers.
- Ask before you change a permission, a hook, or a file that holds a secret. Print the place of a secret, never its value.

Ask for each decision that changes the architecture or that no cited evidence settles. Continue independent work while it waits.

## Phase 0: resolve the environment

1. Resolve the repository root with Git, else the current directory.
2. Read the root and nearest nested `AGENTS.md`, plus rules on agent config, docs, generated files, formatting, or commits.
3. Parse the scope and `--check` arguments.
4. Find the harnesses in use from the repository traces and the installed commands, then read their files.
5. Read [agentic-architecture.md](references/agentic-architecture.md) and [context-budgets.md](references/context-budgets.md) completely.
6. Identify the declared source of truth, managed and generated files, ignored paths, the skill manager, and tool configuration.

Never infer loader behavior from filenames. Inspect the configuration that makes a file discoverable.

## Phase 1: inventory and measure

Run the scripts first. They read files only and call no model:

- `<skill-dir>/scripts/check.py <root>` checks loads, paths, routes, scripts, skills, budgets, hooks, permissions, and secrets. For a managed skill, it checks only the source.
- `<skill-dir>/scripts/loads.py <folder>` shows what each installed harness really loads. Run it at the root and in each folder with its own `AGENTS.md`.
- Run `loads.py` and `evals.py` only on files that you trust, because they start the harness there. For a third-party folder, use only `scan.py`.
- `<skill-dir>/scripts/count_tokens.py` measures one file or the startup stack with the limits in `context-budgets.md`. A stricter local limit wins.

### Complete the inventory

Use `git ls-files`, `find`, `readlink`, and Git status or ignore checks:

- Entrypoints, rules, skills, hooks, agents, commands, output styles, specs, plans, and tasks of each configured tool.
- MCP configuration, and settings that control instruction or skill discovery.
- Agent prompts in CI workflows, and the rule files of tools such as Cursor or Copilot.
- Tool-written memory loaded at startup: the index, stale entries, and learnings worth a place in the tracked files.

### Read the results

Record for each item its role, owner, loader, scope, physical target, tracked or ignored state, and any duplicate.

- Confirm each `FAIL` line in the file before you report it. An example or a planned file is not a defect.
- Treat each `ASK` line as an open question for the user, not as a defect.
- Keep a duplicate route to one target as a finding, even when the harness hides it.
- Read a skill body only when its trigger, size, ownership, or overlap is a finding.

## Phase 2: evaluate

Four aspects get a score from 0 to 10:

1. Instruction quality: correctness, specificity, priority, completeness, contradictions, hard behaviors.
2. Discoverability: loader coverage, triggers, path scopes, entrypoint integrity, no shadowed or unreachable assets.
3. Context efficiency: startup size, duplication, signal density, catalog cost, disclosure, scoped loading.
4. Maintainability: one source of truth, ownership, structure, safe permissions and hooks, stale files, drift risk.

Review each in-scope file with the architecture and signal-density checks in [agentic-architecture.md](references/agentic-architecture.md).

`check.py` ends with the checks that need a reader. Answer each one from the files:

- `facts`: list each port, version, limit, unit, path, and count in the instructions, find its value in the code or configuration, and compare.
- `hooks-work`: send each hook a sample payload of its tool in a temporary folder, and read the exit code and the output.
- `current`: compare each plan, spec, and task with the code. A plan for shipped work is a finding.
- Answer `fail` only with a file and line as evidence.

Then run `check.py` again with `--judged`. It computes the scores. Never set or change a score by hand.

Give each `FAIL` line and each `fail` answer a place in the report: a finding with its file, or one line that says why it is no defect.

### Findings

- Hard failure: unsafe permission, secret in a file, contradiction, broken route, or an eval regression.
- High leverage: wrong fact, duplicate always-on context, stale source, or ambiguous trigger.
- Maintenance: minor metadata, naming, formatting, or organization drift.

## Phase 3: propose and apply

- When the user asked for approval first, present findings, scores, and recommended changes before any mutation.
- Otherwise apply clear, in-scope fixes in the order below.
- Under `--check`, replace every mutation with a precise proposed change.
- Treat missing wiring as repairable, not merely reportable.
- When standard wiring is missing in part or whole, read [project-scaffold.md](references/project-scaffold.md) fully and run its procedure.
- Ask its questions before you create a file. Skip a question only after its evaluation settles the answer.
- Create only what is missing and never overwrite.

### Fix order

1. Ask about unsafe permissions, secrets in files, and broken hooks, and fix what the user accepts.
2. Repair broken or duplicate discovery routes.
3. Resolve contradictions and wrong facts, and preserve hard boundaries.
4. Remove recoverable duplicates, stale plans, and proven orphans.
5. Compress the always-on stack.
6. Move path-specific or procedural detail behind scopes and skills.
7. Split large files by responsibility, tighten descriptions, and pick one winner for duplicate skills.
8. Add measurement or guards that prevent the same drift.

### Third-party skills

- Check, install, pin, and update each third-party skill per [skills.md](references/skills.md).
- Under `--check`, or without network or external authority, report drift without updating.

## Phase 4: verify the candidate

After editing:

1. Run `check.py` with fresh `--judged` answers, and explain any remaining score below 8.
2. Run `loads.py` again. A new or repaired instruction file that no harness shows is a broken route, not a finished fix.
3. Validate frontmatter, JSON, TOML, links, symlinks, hook syntax, and the affected repository checks.
4. Inspect the diff for churn, banned prose, user changes, and any path outside the repository (`~`, `$HOME`, `/Users`, this skill's files).
5. For a new instruction line, or when the user asks, run its evals per [behavior-evals.md](references/behavior-evals.md). For a rewrite, compare the old and the new meaning by reading.

## Phase 5: recap

Lead with a one-line verdict. Then report only the parts that have content:

- Scope: resolved root, narrowed scope if any, harnesses, and applied or `--check` mode.
- Changed, or Would change under `--check`: one line per fix with its reason.
- Loads: the harnesses in which `loads.py` showed the files, and those that gave no answer.
- Metrics: before and after startup context, largest files, and catalog size.
- Scores: the output of `check.py`, before and after. Give one set under `--check`, or when the repository had no agentic files.
- Questions, after a scaffold: for each one, the answer of the user or the evaluation that settled it.
- Decisions pending: unresolved choices and the recommended option.
- Follow-ups: only work that needs the user or an external system.

## User scope

- Run `check.py --user`, and `loads.py` in a new empty temporary folder, then do the same phases for the user-level files of each harness.
- Never open a file that can hold credentials. Report each `SKIPPED` line, and ask the user to check that file.
- Ask before each edit, because a user-level change affects every project.
- When the home folder is a repository, or a file is a link, edit the tracked source.
