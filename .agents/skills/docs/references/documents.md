# Formats of other docs

## Choose by the need of the reader

| The reader wants to                | Write                      | Title                          |
| ---------------------------------- | -------------------------- | ------------------------------ |
| Learn by doing, with no experience | Tutorial                   | The result: "Build a ..."      |
| Finish one task                    | How-to guide               | The task: "Restore a snapshot" |
| Look up a fact                     | Reference                  | The thing: "Configuration"     |
| Understand a choice or a design    | Explanation                | The topic: "How retries work"  |
| Stop an alert or an incident       | Runbook                    | The name of the alert          |
| Know why a decision was made       | Decision record            | The decision                   |
| See what changed in a version      | Changelog or release notes | The version                    |

Keep one type in each page. Link to the others.

## How-to guide, tutorial, reference

- How-to guide: goal, requirements, numbered steps, how to check the result, errors with their fix. No theory.
- Tutorial: one path that always works, with the output after each step. No options and no alternatives.
- Reference: the structure of the code, one entry for each item, the same fields in each entry. Facts only.

## Runbook

1. What the alert means, its effect on users, and the owner.
2. The actions that make it worse.
3. One command that shows the state, and how to read its output.
4. One section for each cause: how to recognize it, the fix, the risk.
5. How to confirm that the alert clears.
6. Who to contact, and what to send.

### Runbook rules

- Put it at the path in the runbook link of the alert.
- Write each step for a person who wakes up at night: one command, one expected result.
- Name a cause only when the code or the user supports it.
- When the fix or the cause is unknown, write only who to call. Do not explain what the repository lacks.

## Changelog

- Follow the format that the file already has, or the release tool that writes it. With neither, use Keep a Changelog.
- Heading: `## [2.0.0] - YYYY-MM-DD`, newest first.
- Groups: `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`. Use only those that have entries.
- Start a breaking entry with `**Breaking:**`, put it first in its group, and say what the user must change.
- Read the commits since the last tag, with their bodies. Write what changed for the user, not the commit subject.
- Leave out dependency bumps for development, refactors, tests, typos, and a change that was reverted before the release.

Release notes explain one version to its users: the changes that matter most, the upgrade steps, the known issues, and a link to the changelog.

## Files that GitHub shows

GitHub reads these from `.github/`, then the root, then `docs/`, and shows the first one. Edit the copy that it shows.

- CONTRIBUTING: how to report, set up, test, and send a change, and what a change needs before it merges. Real commands only.
- SECURITY: supported versions, the private way to report, and what happens next. Never send the reader to a public issue.
- With no private contact, link to the report form of the GitHub repository, `/security/advisories/new`, and ask the owner to enable it.
- CODE_OF_CONDUCT: use a published text, such as Contributor Covenant, with no edits. Ask for its contact.
- SUPPORT: where to ask which question, and what to include.
- An organization can hold its defaults in a repository named `.github`.

## Decision record

- Title with number, status, context, decision, consequences. One decision, about one page.
- Use the next free number, the template of the folder, and the date of the decision.
- Never rewrite an accepted record. Add a new one, and mark the old one as superseded with a link.
