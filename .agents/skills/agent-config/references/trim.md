# Trim the instructions

Find the lines with the least value in scope, and delete those that the user does not keep. Do not score, repair, or move anything in this mode.

## Find

Read each instruction file in scope in full. Leave out managed skills and generated files. A line is a candidate when one of these reasons applies:

- Another file or skill in scope says it, or a hook, lint rule, type, or test enforces it.
- The `--help` or the docs of the installed tool state it.
- Agents do it with no instruction. Say that this is a judgment, unless an eval proves it.
- No file routes to it, or it names a thing that is gone.

Never list a line that guards secrets, deletes, history, payments, or permissions with the others. Show it apart, with its reason.

## Ask

1. Show the candidates in one list: file, quoted line, reason, and tokens saved. Put files that load in each session first, then the largest saving.
2. Give the total of tokens before and after.
3. Ask with multi-select questions which lines must stay, and quote one line in each option. An unmarked line is a deletion.
4. With `--check`, stop after the list.

## Apply

Do the steps in the Apply section of [confirm.md](confirm.md). Then report the tokens before and after, and the lines that stayed.
