---
name: session-history
description: "Searches and reads past agent sessions. Use when a session is named by title or id, for what was done or decided before, to resume another session, or for details lost to compaction."
---

# Session history

The script indexes local session transcripts and prints compact text. Do not open transcripts with `jq` or `cat`.

```bash
python3 <skill-dir>/scripts/sessions.py search "rate limit" retry
python3 <skill-dir>/scripts/sessions.py read fix-login-bug-2
python3 <skill-dir>/scripts/sessions.py list --since 2026-01-01
```

- `search` finds where something was said or decided, only in sessions of the current repository. A quoted phrase must match in order.
- Add `--project <path>` only when the user names that project.
- `read` finds a named session in all projects by title, id, or id prefix. It shows the latest compaction summary and the later turns.
- Exit status 3 from `read` means that several sessions share the title. Show the list and ask the user which one to use.
- `read` stops near 12,000 characters and tells what it left out. Add `--grep '<regex>'` for one part or `--full` for all.
- `list` shows the recent sessions of the current repository.

To continue work from a session, read its resume view first. Then examine the current files before you act, because the record can be older than the working tree.
