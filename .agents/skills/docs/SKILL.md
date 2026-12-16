---
name: docs
description: "Writes, improves, and audits a repository's docs for people: README, CONTRIBUTING, CHANGELOG, guides, runbooks. Use for /docs or when a doc is missing, stale, or unclear. Supports --check."
---

# Docs

Write, improve, or audit the docs that people read in a repository. The repository is the source of each fact.

## Request

- Take the target from the request: a file, a folder, a topic, or a problem that a doc must solve.
- With no target, audit each doc for people and repair it. When the repository has no README, write it.
- With `--check`, change no file. Report each finding with its file and line, the source that proves it, and the fix.
- Create no other doc. Name the missing ones in the report.

## Limits

- Change only docs for people. Report a defect in the code or in a file for agents, such as `AGENTS.md`, and leave it.
- Never change a license file or a license statement. When two statements disagree, ask.
- When a doc describes a feature that the code does not have, and nothing replaces it, keep the text and ask. It can be planned or stale.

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

## 3. Write

- Include a section only when the repository has content for it.
- When the code disagrees with a comment or an old doc, take the value from the code. Keep a useful fact that only a comment states.
- Put a warning before the command that it is about, and say exactly what the reader can lose.
- Keep each fact in one doc, and link to it from the others. Link each new doc from the README, the docs index, or the navigation file.
- Write only what the repository or the user states. Never invent a threshold, a contact, a policy, a URL, or an output.
- Keep gaps, defects of the repository, open questions, and notes about your work out of the doc. Put them in the report.
- In a doc that exists, change only what is wrong, missing, or empty of facts. Keep the voice, the stories, and the punctuation of the author.
- When you shorten a text, keep each caution, limit, and number.

## 4. Verify

1. Run each example and command that is safe and local, in a temporary copy. Paste the real output.
2. When a step in the doc cannot work with the current code, say so at that step, and report the defect.
3. Resolve each relative link and each anchor, and compare each table with its source.
4. Check each statement in the report too, such as "there is no tag", with the command that proves it.

## 5. Report

1. Lead with the result and the files that changed.
2. Ask for each fact that the reader needs and the repository does not hold.
3. List each contradiction: a documented feature that the code does not have, licenses that disagree, a comment that is wrong.
4. Say which commands and examples you ran, and which you did not.

When only the owner can decide, ask with the question tool of the host, or at the top of the report when there is none. Continue with the rest.
