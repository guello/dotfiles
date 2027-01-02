@~/.agents/AGENTS.md

# Claude Code

## Delegation

- Choose the subagents, model, and effort per part: best result, lowest cost.
- When a message contains `/dispatch` or `/spawn` in any position, read `~/.claude/commands/<name>.md` and follow it for that part.
- Before you start a subagent, load the `claude-pi` skill.
- Give independent side work with a result that you can check to the `pi` subagent. When that type is not available, use `ask pi` of the skill.
- A part that needs this context or Claude's judgment goes to a native subagent.
- Never pick a Fable-class model for a workflow or orchestration stage. Use one there only when the user names it.
- When a Fable-class review is necessary, run it after the workflow as a standalone subagent, and ask the user first.
- Ask also before a review in a fork when the session runs on a Fable-class model, because a fork keeps that model.

## Worktrees

- Set up a new worktree with no question: install the dependencies from the lockfile and copy the untracked env files.
- Run the app of a worktree on the first free port after the default port of the app.

## Worktree cleanup

- When the work is ported or discarded, remove the worktree and each branch that it created, in the same turn and with no question.
- When a branch has commits that exist nowhere else, report them and keep the branch.
- A worktree is stale when its PR merged or closed, its lane ended, or no agent uses it.
- Before removal, stop by PID each process that runs from the worktree. Never stop a process by name pattern or one that the user started.
- When a worktree contains uncommitted changes, report them and keep the worktree.
- Remove with `git worktree remove --force`, then run `git worktree prune`.

## Memory and artifacts

- Keep each `MEMORY.md` entry to one line of about 100 characters, 150 at most.
- Before you create an artifact, list your artifacts. When one covers a related topic, add a new page to it and change no other page.

## Reply length

Keep each reply short: the user reads only the result and the decisions that need them.
