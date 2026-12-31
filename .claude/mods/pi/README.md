# Claude Code Pi

Claude Code mod that runs [Pi](https://pi.dev) in native background sessions and subagents. They look and work like those of Claude.

The mod is only the interface. The script of the [`claude-pi`](../../../.agents/skills/claude-pi) skill starts Pi and checks the money limits, so keep the skill folder. The skill can be off in the settings, and it works without the mod. The agent file [`pi.md`](../../agents/pi.md) gives the sessions and subagents their name, model, and color.

## Start

- `/pi <task>` starts a background session on the task, with no turn of Claude. It works in a session and in the input of `claude agents`.
- `pi <task>` or `@pi <task>` does the same in the input of `claude agents`. In a session, `@pi <task>` starts a subagent.
- `claude --bg --agent pi "<task>"` starts one from the shell.
- Claude starts the subagent `pi` for a part of its own work.

The router of Pi picks the model and the effort. Claude Code names this choice `Pi`, the model of the agent file. To choose them, write a first line in the prompt, such as `pi: <provider/id> high read-only`. For a review, use the model `router/review`, which is never Claude and sets its own effort. Each part is optional, and an unknown word stops the run with an error.

`read-only` leaves only the tools that read and search. It also works in a later message, and it stays on for the rest of the session. In plan mode, Pi is always read-only, and so is a session that `/pi` starts there. When `read-only` or plan mode comes during a turn that can write, that turn ends, and you send the message again.

## Sessions

In the list of `claude agents`, the name of a Pi session has a purple background, and `a:pi` shows only these sessions. Open, reply, rename, stop, and remove work as for each other session. To delete one with its conversation, open it and run [`/delete`](../session).

Enter opens a session in place. To see it in another tab or window, run `claude attach <name>` there.

An open Pi session shows `π` in the footer. The [status line](../statusline) shows `Pi`, then the model of the last answer. A Pi subagent has a `π` in its row. A message during a turn reaches Pi before its next step. Pi keeps the conversation, so a stopped session continues with all its context.

## Limits

- Mods do not run in the list of `claude agents`. It cannot hide the Pi sessions, show a `π`, or open a session in a pane or tab.
- The auto mode check of Claude does not review the commands of Pi. Pi checks them itself with the same allow, ask, and deny rules, and asks in the session.
- `/rewind` does not rewind Pi. Pi keeps the later messages.
- The effort in the status line is the setting of Claude Code. It is not the effort that the router picked.
- The header shows the model of the start, not the one that the router picked.
- `claude --resume <id>` opens a Pi session with your default Claude model. Add `--agent pi`, or open it from the list.
- Pi compacts its own conversation, so `/compact` does nothing.
- When a running Claude session changes to a Pi model, Pi does not know the earlier messages.
