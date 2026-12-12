# Claude Code shell

Claude Code mod that runs a shell command and shows its output to the user only, also while running.

## Usage

- `/sh <command>`: runs `<command>` as `!<command>` does, and draws the output under `⎿` with the colors of `!`.
- `!!<command>`: type `!` twice, then the command, then Enter. It runs as `/sh` does and draws as a `!` row, with `!!` as its mark.
- After the second `!`, the box holds only the command and the hint reads `!! for shell mode (no context)`. Backspace in an empty box goes back to `!`.
- The hint and the `!!` mark of a row have the `bashBorder` color of `!`, so they follow the theme.

When you send `/sh` from another client, such as the web or the desktop app, it answers in a code block without colors.
The block starts with `$ <command>`, and `Exit code N` follows a failure.

The command runs while Claude works. Its output does not go to the model, and it starts no turn.

- The command runs in `$SHELL` in the session directory.
- The mod loads the latest shell snapshot of Claude Code first, so aliases, functions, and `PATH` are the same as for `!`.
- The timeout is `BASH_DEFAULT_TIMEOUT_MS`, or 2 minutes, and 10 minutes at most.

## Limitations

- A `cd` lasts for that command only. The session directory, `!`, and the Bash tool of Claude do not move.
- The output shows when the command ends. It does not stream. Until then, the hint line ends with `running <command>`.
- Over Remote Control, Claude Code stores the `/sh` row without its arguments and sends its output to the model. Treat that output as context.
- The command gets no input. An interactive program reads end of file.
- A `!!` command goes into the prompt history with a zero-width marker. Recalled, it shows as `! <command>` with the `!!` hint and runs as `!!`.
- The mod appends the entry to `history.jsonl` in the format Claude Code uses now. A change of that format breaks this step without an error.
- After a recalled `!!` entry runs, the next Up goes to the entry before it, not to the one that ran. No mod hook resets the history position.
- The mode mark at the left of the box stays a pink `!`. No mod hook draws it or sets its color.
