# Tidy

A tidy joins, reorders, or rewords commits that already exist. Only the candidates of step 4 in the skill can change.

- Do it when the user asks, for example with "tidy" or "max 3 commits".
- Else propose it only for a clear reason: open `fixup!` commits, "wip" commits, or a commit that only fixes an earlier unmerged one.
- Ask one question for the whole tidy, with the old and the new list of commits.

## Run

To tidy, write the full new list to a scratch file and run `fold.sh <oldest changed commit> <file>`:

- List each commit from that one to the tip, oldest first: `pick <hash>` keeps it, and `fixup <hash>` joins it to the line before.
- For a new message, first make an empty commit with `git commit --allow-empty -F <file>` in the `amend!` form of step 6 in the skill. Then put `fixup -C <its hash>` after the lines of its target.
