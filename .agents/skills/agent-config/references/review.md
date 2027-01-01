# Review the preferences

An audit proves facts and routes. Only the user can say that a preference still holds, so ask about each one.

Do not audit, score, or compress anything in this mode. Change only what the user marks, and move only what the user accepts in the structure step.

## Collect

1. Read in full each instruction file in scope: entrypoints, rules, references, and local skills. Leave out managed skills and generated files.
2. List in a scratch file each statement of a choice, with its file: how to work, what to use or avoid, a limit, or a permission.
3. Leave out a fact that a check can settle, such as a path, a port, or a version. Check it yourself, and report a wrong one.
4. Mark each statement that another file, the agent memory, the code, or the recent commits contradict.

## Order

1. With more than 60 statements, first ask how far to go, and give the number of statements of each choice: contradictions, session files, or everything.
2. Ask about the marked statements, one question each. Quote both sides with their files, and ask which one holds.
3. Ask about the others, file by file. Start with the files that load in each session, and end with the skills.
4. End only when each statement in the chosen part has an answer or the user stops. Many rounds are no reason to stop.

## Questions

- Use the question tool: `AskUserQuestion` in Claude Code, `ask_user_question` in Pi. With no such tool, number the questions in the chat and wait.
- Use multi-select questions: "Which of these no longer hold?", with the name of the file. Ask up to 4 in one round.
- Make "All still hold" the first option, then give up to 3 options. Each one quotes one statement, or related lines that stand or fall together, with their count. Never give only a topic such as "Git rules".
- End each option with your verdict and a short reason, such as "Suggestion: keep" or "Suggestion: delete, the CLI help says it".
- Give the number of statements that are left in the first question of each round.
- When the verdict is a deletion or a change, a mark accepts it. For each other mark, ask for the new value in the next round, with deletion as one option.

## Structure

Do this step only with no path or with `--global`, after the last statement, because deletions change which files are necessary.

1. Show the current tree of the files in scope, without managed skills and generated files.
2. Show the tree that you propose, with a reason for each file or folder to move, rename, merge, split, or delete. With nothing to improve, say so.
3. Ask about each change, and about each rule that the tree follows: the logic of the folders, the file names, and the grouping.
4. After a move, update each route, import, link, and eval that names the old path.

## Apply

1. Edit the canonical source when the last statement of a file has its answer. The answer is the approval for that edit, also at user level.
2. Search the other files in scope for the same choice, and change it there too.
3. Change the eval of each changed line, and delete the eval of each deleted line.
4. Run `<skill-dir>/scripts/check.py` on the scope, and repair what your edits broke.

## Report

- Each changed or deleted statement, with its file, the old value, and the new value.
- Each wrong fact, with its proof.
- The files that the user confirmed in full, and the files that are left. Name the command that continues with one of them: `/agent-config review <path>`.
