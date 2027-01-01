---
name: docs
description: "Writes, improves, and audits a repository's docs for people: README, CONTRIBUTING, CHANGELOG, guides, runbooks. Use when such a doc is missing, stale, unclear, or too long, or no longer matches the code."
argument-hint: "[doctor|review|trim] [target]"
---

# Docs

Write, improve, or audit the docs that people read in a repository. The repository is the source of each fact.

## Request

- Take the target from the request: a file, a folder, a topic, or a problem that a doc must solve.
- With no command, write or repair the target.
- With no command and no target, audit each doc for people and repair its facts, its selection, and its form. When the repository has no README, write it.
- `doctor`: change no file. Report each finding with its file and line, the source that proves it, and the fix.
- `review`: do the `doctor` checks, then ask the user about each finding and about each statement that no source proves, such as a policy. Apply the answers.
- `trim`: list the text that the reader needs least, with the reason, the largest cut first. Ask which parts stay, then delete the others.
- Never list a caution, a requirement, or a lookup table for `trim`.
- When you load this skill with no typed command and the user asked for no change, work as `doctor`. A question is not a request for a change.
- Create another doc only when the request names it. Name each missing doc in the report.

## Limits

- Change only docs for people. Report a defect in the code or in a file for agents, such as `AGENTS.md`, and leave it.
- Never change a license file or a license statement. When two statements disagree, ask.
- When a doc describes a feature that the code does not have, and nothing replaces it, keep the text and ask. The text is possibly a plan or stale.

## 1. Read the repository

1. Find the root with `git rev-parse --show-toplevel`. With no Git, use the nearest folder that holds a manifest or a README, or ask.
2. At the root, run `git ls-files`, and list the root and `docs/` for docs that are not committed.
3. Never search the disk below the root for files that Git does not track: the root can be a home folder.
4. Read each rule that the repository declares for docs: the contributing guide, a style guide, the linter configuration, the agent instructions.
5. Read two docs of the same type when they exist, and copy their layout and voice. A declared rule or an existing pattern wins over this skill.
6. Read the source of each fact: manifest, lockfile, entry points, CI workflows, `git tag`, and `git remote -v`.
7. Search the code for each environment variable that it reads.

## 2. Read the format

Before you write or judge a doc, read the file for its type, also when you know the type well:

- README: [references/readme.md](references/readme.md).
- Any other doc, also a changelog: [references/documents.md](references/documents.md).
- A doc that a registry, marketplace, or hub shows: also [references/platforms.md](references/platforms.md).

Read [references/sources.md](references/sources.md) only when someone asks where a format comes from.

## 3. Select

- Keep a sentence only when the reader of the doc acts on it or decides with it. That it is true is not sufficient.
- Leave out how the code works inside, and a fact that the docs of the platform state.
- Leave out a limit, a failure, or a status that the project reports when it occurs. Keep one that the reader must know before the start.
- Leave out what the reader sees at the first run. From a long output, show only the part that the reader must know before.
- Include a section only when the repository has content for it and the reader has a question that it answers.
- Keep each fact in one doc and in one place of that doc, and link to it from the others.
- Delete what these rules leave out. Never move it to another doc.

### A doc that exists

- Change only what is wrong, what fails a limit of `measure.py`, and what is of no use to its reader.
- Add only what a main task needs and the doc does not have. Never add a section only because the format lists it.
- Never merge, split, move, or write again a part that is correct.

## 4. Write

### Facts

- When the code disagrees with a comment or an old doc, take the value from the code. Keep a useful fact that only a comment states.
- Write only what the repository or the user states. Never invent a threshold, a contact, a policy, a URL, or an output.
- Keep gaps, defects of the repository, open questions, and notes about your work out of the doc. Put them in the report.
- Link each new doc from the README, the docs index, or the navigation file.

### Form

- Show each use as code that the reader can paste and run. Never replace an example with a description of it.
- For an example that is a part of a file, say where the part goes.
- Put a requirement, such as a setting or a permission, beside the example that needs it.
- Give one paragraph one topic. Use a list for parallel facts and a table for a lookup.
- Put a warning before the command that it is about, and say exactly what the reader can lose.
- In a doc that exists, keep the voice, the stories, and the punctuation of the author.

## 5. Verify

Under `doctor`, report what a step would change. Under `trim`, do steps 1 to 5 only on the text that you cut, and skip the reader test.

1. Run each example and command that is safe and local, in a temporary copy. Paste the real output.
2. When a step in the doc cannot work with the current code, say so at that step, and report the defect.
3. Compare each table with its source.
4. Check each statement in the report too, such as "there is no tag", with the command that proves it.
5. Run `<skill-dir>/scripts/measure.py` on each doc that you wrote or audited. Repair each link that it reports.
6. When a README fails the prose limit, write it again from its format. Take from the old text only what the new text needs.
7. When a doc fails only another limit, repair only the part that fails.
8. A limit is a maximum, not a target. To pass, never pack text into long lines, cut an example or a caution, or move text to another doc.

### Reader test

Do this test for each README and guide that you wrote or audited, after the other checks pass.

1. Give only the doc to a subagent with no context, on a small model. With no subagent tool, read only the doc yourself.
2. Ask it to do each main task from the doc alone: to write the commands or the file, with no guess.
3. Ask it to list what it did not find, what it read two times, and what a new reader can skip.
4. Add what it did not find, and write again what it read two times.
5. Cut what a new reader can skip, apart from a caution or a lookup table.

## 6. Report

Keep it short, and leave out each part that has no content.

1. Lead with the result and the files that changed.
2. Ask for each fact that the reader needs and the repository does not hold.
3. List each contradiction: a documented feature that the code does not have, licenses that disagree, a comment that is wrong.
4. Say which commands and examples you ran, and which you did not.
5. Name each part that you cut and did not move, so that the owner can restore it.
6. Give the output of `measure.py` and the result of the reader test.

When only the owner can decide, ask with the question tool of the host, or at the top of the report when there is none. Continue with the rest.
