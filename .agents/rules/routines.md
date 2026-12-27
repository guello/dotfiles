# Routines

A routine is the instruction file of a cloud scheduled task. Applies to `~/.agents/routines` and to all scheduled tasks.

## Mechanism

- `~/.agents/routines` is a clone of the private repository `agent-routines`. The dotfiles ignore it.
- Each run clones the default branch of `agent-routines` and reads one file. An edit takes effect only after its push to `main`.
- The GitHub file is the only source. Never copy its text into the task.
- A task whose prompt is one short line and needs no tools keeps that prompt inline, with no file and no repository.

## File

- Use one file at the root for each task, with a kebab-case name for the job, not for the artifact or the tool.
- Make the file self-contained: the run sees no local file, no memory, and no rule of `~/.agents`.
- Do not add an `AGENTS.md` or a `CLAUDE.md` to the repository, because each run would load it.
- Write no secret and no payment data in it.

## Task

- Attach `https://github.com/<owner>/agent-routines` as the only repository. No GitHub connector is necessary.
- Use this exact prompt, and change only the file name:

  ```text
  Follow `<file>.md` in the attached repository. If you cannot read the file, send the notification "Scheduled task failed: instructions not found." and stop.
  ```

- Put all other instructions in the file, also the limits, such as a ban on changes to the repository.
- Before you rename or delete a file, find the task that names it, and change both in one turn.
- After you change the file, the task, or its environment, read the log of the next run. The status "Succeeded" does not prove that the work succeeded.
- When the GitHub connection of the Claude account is lost, runs are skipped, and the task turns off after 72 hours.
- In Claude Code, read and change a task with the `RemoteTrigger` tool or `/schedule`. Only the user can delete one, at `claude.ai/code/routines`.
