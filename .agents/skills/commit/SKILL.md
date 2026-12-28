---
name: commit
description: "Commits changes: splits them, asks about each message, folds fixes into unmerged commits, and pushes. Use for /commit, for each request to commit, amend, fold, or push, and before you propose a commit or ask about one."
argument-hint: "[what to commit, how, or the message] [--push]"
---

# Commit

Turn the current changes into the fewest commits that each hold one complete change. Write a commit only after the user accepts it.

The words of the request are the intent of the user, and they win over each default below. "Commit and push" means the same as `/commit --push`.

- When the user only asks which commit to make, end with the plan and commit nothing.
- When the user accepts a commit whose change block you already showed, such as "yes, commit", make it with no question.
- When the user asks only for a push, go to step 7.

## 1. Read the state

- Read the branch, the staged, unstaged, and untracked changes, and the full diff. Never judge a change by its file name.
- With a remote, run `git fetch`, then list the unmerged commits and which of them are pushed.
- Read [messages.md](references/messages.md) before you write a message. The written rules and the commitlint configuration of the repository win over it.
- When a merge, rebase, or cherry-pick is open, the next commit completes it. Propose only how to finish it, never a fold.

### Branch

When you are on the default branch and its history shows merged pull requests, first ask one question: a new branch with a proposed name, or stay.

## 2. Find the scope

Use the first line that applies:

1. The paths, lines, or topic that the user named.
2. The staged changes, when there are any. The user staged them on purpose, so leave the rest unstaged.
3. The changes made in this session, when the tree also holds other changes.
4. All changes.

- Hold back secrets, conflict markers, debug code, build output, and unfinished work. Name the file and the line, and ask.

## 3. Split

- Make one commit per reason to change, not per file or folder. Keep the code with its tests, docs, and lockfile.
- When one or two commits are both sensible, propose one. A number or a grouping from the user is a limit.

## 4. Fold

Prefer a fold to a new commit when a change fixes, completes, or adjusts what an unmerged commit introduced.

- Find the commit with `git blame` or `git log -L` on the changed lines. The same file or topic is not enough.
- On a feature branch, each commit that is not in the default branch is a candidate, also when it is pushed.
- On the default branch, only the commits that are not pushed are candidates.
- A commit is no candidate when its pull request is merged, another person wrote or pushed commits after it, or a merge commit follows it.
- When the user asks for a fold that this list excludes, name the reason and propose a new commit.
- When the target message no longer covers the result, propose a new message for it too.

Check a merged pull request with `gh pr view --json state`, because a squash merge leaves the commits out of the default branch.

### Tidy

A tidy joins, reorders, or rewords commits that already exist. Do it when the user asks, or propose it for open `fixup!` or "wip" commits. Read [tidy.md](references/tidy.md) first.

## 5. Decide and run

With more than one action, first list all of them in the chat, one short line each, and name what stays out. Then do these steps for one action at a time:

1. Show its change block in the chat.
2. Ask what to do with the question tool: `AskUserQuestion` in Claude Code, `ask_user_question` in Pi.
3. Run the answer per step 6, and give the result in one line.
4. Go to the next action. After a fold, read the hashes again, because they changed.

When an action needs a later one, ask about it in its turn and run it after that one.

### Change block

Write it like a very short pull request:

````markdown
### `<type>(<scope>): <description>`

Fold into `<hash>`, only for a fold. One or two sentences: what changes for the user of this code, and why. Link an issue, a doc, or a related commit when one helps.

- [`path/to/file:line`](path/to/file:line): the new behavior, not the edit.

```diff
the few lines that show the change best
```
````

- Give one list entry per change, with its file. Group files that change for the same reason.
- Leave out the diff when the list already says it all, such as for a new or a moved file.
- Put the commit body, when there is one, in the description word for word.

### Questions

- Write the change block in a message before the one that opens the dialog, because the dialog hides the text of its own message.
- Name the content in 2 to 5 words: "Commit <content> as `<message>`?" or "Fold <content> into `<hash>` `<subject>`?". Repeat no details.
- Offer 2 to 4 short options, the best one first: do it, another message or target that is as sensible, or leave it out.
- Say when a fold target is pushed, because it then needs a force push.
- A free answer is a message, which you use word for word, or an instruction, such as "merge with the next".
- Do not ask about a message, a target, or a choice that the user already gave or accepted.
- When the request does not name a push and a remote exists, the push is the last action.
- When the question tool is missing or gives no answer, end with the change blocks and the questions of all actions, and wait.

## 6. Commit

Never stash, reset, or check out the files of the user. Everything out of scope stays as it was, staged or not.

1. Save the staged state: `git write-tree`.
2. Empty the index with `git read-tree HEAD`, then stage only the content of the action:
   - Whole files: `git add -- <paths>`, or `git restore --staged --source=<saved tree> -- <paths>` when the scope is the staged changes.
   - Hunks: write a patch with only these hunks to a scratch file, then `git apply --cached --recount <patch>`.
3. Compare `git diff --cached` with the change block, then commit:
   - A new commit: `git commit -F <message file>`.
   - A fold: `git commit --fixup=<hash>`.
   - A fold with a new message: `git commit -F <file>`, with `amend! <hash>` as the first line, an empty line, then the full new message.
4. After a fold, run `<skill-dir>/scripts/fold.sh <oldest target>`. It works while the tree has changes, and it changes no file.
5. Stage again what was staged and is not committed.

### Failures

- When a hook rejects a commit, show its output and fix the cause. When the fix changes the code or the accepted message, ask first.
- Never use `--no-verify` or turn off signing. When signing fails, ask the user to unlock the key.

## 7. Push

Push only when the request or an answer says so. Then run it after the last commit with no more confirmation:

- Without rewritten pushed commits, run `git push`.
- With rewritten pushed commits, run `git push --force-with-lease=<branch>:<remote hash from step 1>`. Never force-push the default branch.
- When the remote has new commits, stop and ask.

## Report

- List each commit as `<short hash>` `<header>`, with the folds and the push.
- When pushed commits were rewritten and not pushed, give the force-push command.
