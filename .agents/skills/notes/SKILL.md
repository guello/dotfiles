---
name: notes
description: "Saves, finds, updates, archives, and runs the user's notes, saved prompts, references, and todo list, and recaps past meetings. Use when the user says note, save, or names their notes, prompts, references, or todo list, or asks to recap a meeting or what was said, decided, or left to do in one."
---

# Notes

Before the first file operation, run `echo "${NOTES_DIR:-$HOME/Documents/Notes}"` and use the absolute path that it prints.

- For a past meeting, call, or recap, read `references/meetings.md` first.
- Save a prompt to `prompts/` with its text unchanged.
- Before you run a saved prompt, state its file name.
- Before a save, look for a note on the same topic and offer to append to it.
- When the folder does not exist or the destination is not clear, ask and list the folders.
- Write no front matter, no title line, and no metadata such as a date, source link, or session line. Start sections at `##`. Only a meeting recap has front matter.
- Write a placeholder for each token, key, or password, and do not ask.
- Never overwrite: when the name exists, ask whether to append, replace, or use a new name. An archived note keeps its name.
- Search everything except `archive/`. Search `archive/` only on request or when nothing else matches.
- Each `docs/` folder holds client and business documents. Search, read, and copy them freely.
