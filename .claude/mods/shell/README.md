# Claude Code shell

Claude Code mod that runs a shell command and shows its output to the user only.

## Usage

- `/sh <command>`: runs `<command>` as `!<command>` does, and draws the output under `⎿` with the colors of `!`.
- `!!<command>`: type `!` twice, then the command, then Enter. It runs as `/sh` does and draws as a `!` row, with `!!` as its mark.

The output of `/sh` and `!!` does not go to the model, and it starts no turn. While Claude works, `!!` in the terminal runs at once. `/sh` waits for the end of the answer, because Claude Code sends the output of a command that runs during an answer to the model.

- The command runs in `$SHELL` in the session directory.
- The mod loads the latest shell snapshot of Claude Code first, so aliases, functions, and `PATH` are the same as for `!`.
- The timeout is `BASH_DEFAULT_TIMEOUT_MS`, or 2 minutes, and 10 minutes at most.

### Phone, web, and desktop app

Over Remote Control, use `/sh <command>`. Claude sees neither the command nor the output. `!` and `!!` work only in the terminal: from another client, Claude gets them as a normal message.

The output shows in a code block without colors, and `Exit code N` follows a failure.

## Limitations

- A `cd` lasts for that command only. The session directory, `!`, and the Bash tool of Claude do not move.
- The output shows when the command ends. It does not stream. After 300 ms, the hint line ends with `running <command>` until the command ends.
- The mod removes the command from the stored `/sh` row, because Claude can read that row. The terminal shows the command above the output, and the colors, until the session restarts.
- The phone, web, and desktop app do not show a `!!` command that you run in the terminal. They show `/sh`, but only its output.
- Claude Code puts `shell: ` before the output. The mod removes it from the stored row.
- The command gets no input. An interactive program reads end of file.
