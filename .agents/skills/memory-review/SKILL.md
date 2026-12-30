---
name: memory-review
description: "Reviews agent memory: deletes notes that a check proves stale, asks about the rest, and compacts the MEMORY.md index. Use for /memory-review or to review, clean, verify, prune, or compact memory."
argument-hint: "[--check | --ask] [--all]"
---

# Memory review

Keep memory true and small. Delete what a check proves stale, ask the user about what only the user can confirm, and keep the rest. Then compact the index.

The memory folder holds `MEMORY.md`, the index that loads into each session, and one `.md` note per fact.

A note has the frontmatter `name`, `description`, and `metadata.type`: `user`, `feedback`, `project`, or `reference`.

## Modes

- No argument: review the memory of the current project, apply the changes, and report.
- `--check`: classify and report the plan. Write nothing.
- `--all`: review each project folder of the store. With no store, say that only the current project is reachable, and review it.
- `--ask`: do the same review, then confirm each statement of each note with the user. See Ask mode.

## Locate

- Use the memory folder that the system prompt names. When it names none, stop and say so.
- Never guess the folder of another project.
- Run `sh <skill-dir>/scripts/check.sh <memory-dir>`, where `<skill-dir>` is the folder of this file.
- The `git:` line gives the store, its `HEAD`, and the path of the memory folder in it. `git: none` is a plain folder with no history.
- In a store, a project folder is each folder of the store that holds a `MEMORY.md`.

## Check findings

- `cap`, `limit`, `long`, `missing`, `frontmatter`, `type`, `key`, `conflict`, `clash`, `link`, and `same` make the script exit 1. Fix each one.
- `key` and `repeat` are leftovers of a merge between two machines. Keep the value that the live state confirms, else ask.
- `clash` is a `*.local.md` file from a link conflict. Merge it into its main note, then delete it.
- `same` names two exact duplicates. Delete one and keep one index line.
- `unindexed` is a note with no index line. Report it, and never re-add it.
- `old` gives the days since the last change. Start with the oldest notes.
- `uncommitted` is a note that Git history does not hold yet.

## Verify

- Read each note in full before you classify it. A description alone proves nothing.
- For each note that names a file, folder, command, flag, setting, version, repository, or URL, check that it still exists or still holds.
- Use cheap local checks, such as `test -e`, `ls`, `command -v`, `--help`, `git ls-files`, or a read of the setting file.
- Use the network only for a note about a remote thing, and only for one read-only call.
- Read a relative path from the project root. In `--all`, check only the absolute paths of another project.

## Classify

Give each note one class:

- delete: a check proves it stale, it is an exact duplicate, or a newer note replaces it.
- correct: a check contradicts a detail, but the fact still holds. Fix the note.
- merge: two or more notes cover one subject. Fold them into the best one, then delete the others.
- de-index: a settled decision that rules, config, or code now holds, or a finished feature or a fixed bug. Remove the index line and keep the note.
- shorten: the index hook says more than a session needs to decide whether to open the note.
- promote: a mechanical mistake that a lint rule, type, test, or hook can catch. Keep it, and propose the check.
- ask: see Ask.
- keep: all other notes.

## Limits

- Never delete on a guess. When the proof is missing, the class is `ask`.
- Never delete a profile, preference, feedback, decision, person, or plan note that no check contradicts.
- Never de-index a note that changed in the last 30 days.
- Leave each index entry whose path starts with `team/` as it is.
- Write only inside the memory folders. Never run a Git command that writes history, and never push: the session hooks sync the store.

## Apply

Skip Apply, Index, and Ask in `--check`.

- In a store, delete a proven-stale note at once when `check.sh` does not list it as `uncommitted`. Git history is the undo.
- In a plain folder, or for an `uncommitted` note, name each candidate with its proof. Delete it only after explicit approval in the same turn.
- When no approval comes, de-index the candidate instead.
- Remove the index line of each deleted note.
- Write today's date as one `YYYY-MM-DD` line to `.reviewed` in each reviewed project folder.

## Index

- Rewrite `MEMORY.md` with one write, never with line edits. A hook can block each edit while the index is over its cap.
- Keep one entry per line, `- [Title](file.md) <separator> <hook>`, with about 100 characters and 150 at most.
- Never move note content into `MEMORY.md`.
- Hold the index at 500 tokens or fewer, with 800 as the cap. Claude Code loads only the first 200 lines or 25 KB.
- Merge and de-index first, because each line costs about 15 tokens before its hook. Shorten only long hooks.
- When the kept entries exceed the cap, merge them or report the cap as too low.
- Run `check.sh` again until it exits 0, except for a deletion that waits for approval.

## Ask

The `ask` class holds two kinds of notes:

- A note that no file, command, or setting can confirm: profile, preference, feedback, decision, person, or plan.
- A note that a check casts doubt on with no proof, or that another note or the loaded instructions contradict.

Ask about them:

- Skip a note of the first kind when its `metadata.reviewed` date is less than 180 days old. With no such date, it was never reviewed, whatever its file date.
- For a contradiction, quote both sides and ask which one holds, whatever the review date.
- Start with the oldest `metadata.reviewed` date, and a note with no date first.
- Ask up to 4 notes at a time with `AskUserQuestion` in Claude Code or `ask_user_question` in Pi. The choices are keep, update, and delete.
- With no question tool, list the notes as open questions and change nothing.
- Apply each answer. Then write today's date as `metadata.reviewed` in the frontmatter of each kept or updated note.

## Ask mode

With `--ask`, these steps replace the choice of notes and the question form of Ask. The age of a `metadata.reviewed` date does not matter.

- List in a scratch file each statement that only the user can confirm. Leave out what a check settled, and the record of a past event.
- First ask about each statement that a check, a newer note, or the loaded instructions contradict. Quote both sides, and ask which one holds.
- Then ask about all the others, note by note, with the oldest `metadata.reviewed` date first.
- Use multi-select questions: "Which of these no longer hold?", with the name of the note, and at most 3 statements in one question.
- Make "All still hold" the first option. Each other option quotes one statement, or related lines that stand or fall together. Never give only a topic such as "Hosting".
- End each option with your verdict and a short reason, such as "Suggestion: keep". A mark on an option means that the user accepts its verdict, when the verdict is a change.
- For any other mark, ask for the new value in the next round, with deletion as one option.
- When the last statement of a note has its answer, apply the answers and write its `metadata.reviewed` date. A stopped run can then continue.
- End only when each statement has an answer or the user stops. Many rounds are no reason to stop.

## Report

- The `index` line of `check.sh` before and after.
- The notes per class, by file name.
- Each deleted file with its proof, and the restore command with the values of the `git:` line: `git -C <store> checkout <head> -- <path>/<file>`.
- The open questions, and after `--ask` the notes that the user did not confirm.
- For each promoted note, the check, the repository, and the file that holds it.
- The distance to the 500-token target. Say plainly when merge and de-index cannot reach it.
