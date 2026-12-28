# Routines

A routine is the instruction file of a cloud scheduled task. Applies to `~/.agents/routines` and to all scheduled tasks.

## Mechanism

- `~/.agents/routines` is a clone of the private repository `agent-routines`. The dotfiles ignore it.
- Each run clones the default branch of `agent-routines` and reads `AGENTS.md`, then one routine file. An edit takes effect only after its push to `main`.
- The GitHub file is the only source. Never copy its text into the task.
- A task whose prompt is one short line and needs no tools keeps that prompt inline, with no file and no repository.

## File

- Use one file at the root for each task, with a kebab-case name for the job, not for the artifact or the tool.
- Write only what is specific to the routine, with its tools and its limits. The run sees only the repository: no local file, no memory, and no rule of `~/.agents`.
- Put the rules that all routines share in the root `AGENTS.md` of the repository, with no list of the routines. Do not add a `CLAUDE.md`.
- Write no secret and no payment data in it.

## Task

- Attach `https://github.com/<owner>/agent-routines` as the only repository. No GitHub connector is necessary.
- Use this exact prompt, and change only the routine name, which is the file name with no extension:

  ```text
  Follow `AGENTS.md` in the attached repository and run the routine <name>. If you cannot read the file, send the notification "Scheduled task failed: cannot fetch routine." and stop.
  ```

- Put all other instructions in the routine file or in `AGENTS.md`, never in the prompt.
- Before you rename or delete a file, find the task that names it, and change both in one turn.
- After you change the file, the task, or its environment, read the log of the next run. The status "Succeeded" does not prove that the work succeeded.
- When the GitHub connection of the Claude account is lost, runs are skipped, and the task turns off after 72 hours.
- In Claude Code, read and change a task with the `RemoteTrigger` tool or `/schedule`. Only the user can delete one, at `claude.ai/code/routines`.
