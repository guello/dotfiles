# Cloud instructions

The instructions of the Claude cloud agents: the global text, projects, and routines. Applies to `~/.agents/cloud` and to all cloud scheduled tasks.

## Mechanism

- `~/.agents/cloud` is a clone of the private repository `agent-cloud`. The dotfiles ignore it.
- Local agents only edit these files and never follow them.
- `AGENTS.md`: the text of Settings > Your Claude > Instructions in claude.ai, which applies to all chats and cloud sessions.
- `projects/<name>.md`: the text of the Instructions field of one claude.ai project, at most 16,000 characters.
- `routines/<name>.md`: the instructions of one cloud scheduled task. `routines/AGENTS.md` holds the rules that all routines share.
- Write no secret and no payment data in the repository. Do not add a `CLAUDE.md`.

## Global text and projects

- Each file holds only the text to paste, with no title and no notes.
- claude.ai does not read the repository. After a change, tell the user to copy the file with `pbcopy < <file>` and paste it.
- When a global rule changes in `~/.agents/AGENTS.md`, update the same rule in the cloud `AGENTS.md`.

## Routine file

- Use one file for each task, with a kebab-case name for the job, not for the artifact or the tool.
- Write only what is specific to the routine, with its tools and its limits. The run sees only the repository: no local file, no memory, and no rule of `~/.agents`.
- Do not list the routines in `routines/AGENTS.md`.
- A task whose prompt is one short line and needs no tools keeps that prompt inline, with no file and no repository.

## Scheduled task

- Each run clones the default branch, so an edit takes effect only after its push to `main`. Never copy the text of a routine into the task.
- Attach `https://github.com/<owner>/agent-cloud` as the only repository. No GitHub connector is necessary.
- Use this exact prompt, and change only the routine name, which is the file name with no extension:

  ```text
  Follow `routines/AGENTS.md` in the attached repository and run the routine <name>. If you cannot read the file, send the notification "Scheduled task failed: cannot fetch routine." and stop.
  ```

- Put all other instructions in the routine file or in `routines/AGENTS.md`, never in the prompt.
- Before you rename or delete a file, find the task that names it, and change both in one turn.
- After you change the file, the task, or its environment, read the log of the next run. The status "Succeeded" does not prove that the work succeeded.
- When the GitHub connection of the Claude account is lost, runs are skipped, and the task turns off after 72 hours.
- In Claude Code, read and change a task with the `RemoteTrigger` tool or `/schedule`. Only the user can delete one, at `claude.ai/code/routines`.
