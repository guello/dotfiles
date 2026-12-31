# Commit messages

The format of each commit message and pull request title. A written rule or the commitlint configuration of the repository wins over it.

## Header

- A fix to a change that is not released yet is not a `fix`. Fold it into that change.
- Use a scope only when one noun names the affected area. Reuse a scope from the history of the default branch when one covers the change.
- A new scope names a whole product area, never one feature, folder, or file path.
- Do not repeat the type as the verb: `fix(parser): handle empty input`, not `fix(parser): fix empty input`.
- Start the summary with a lowercase imperative verb, and keep the correct case of names and acronyms, such as `update GitHub CI`.
- Use no article and no final period. Keep the whole header within 72 characters.
- Name the effect for a changelog reader, not the implementation steps.
- For a new component, write only `add <name> <kind>`, such as `add shell mod`. Put what it does in the body.
- Never write a `(#123)` suffix.

## Body

- Include a body only when the header cannot explain the full intent.
- State the problem or the reason first, as the behavior before the change.
- After the reason, add a sentence only for a fact missing from the header, such as a limit, a side effect, or a decision.
- With no such fact, stop: a body of one sentence is complete. Never end the body with the header in other words.
- Never describe the diff, list the edited files, or refer to the session, the request, or the author: no "as requested", "this commit", or "this PR".
- When the body states the change itself, use the imperative mood, as in the header: "Add", not "Adds".
- Write one fact per sentence, and remove words that the header or the context already make clear.
- Put commands, paths, keys, and code names in backticks. Do not use Markdown headings, tables, checkboxes, or bold text.

```text
fix(export): quote commas in CSV fields

Spreadsheet apps split names with commas into two columns.
```

## Body layout

- Write prose paragraphs in full sentences, with one blank line between paragraphs.
- Use bullets only for independent changes that one reason cannot join, and introduce the list with a sentence. Never write a body of bullets only.
- Start each bullet with a hyphen, one space, a capital letter, and an imperative verb. Omit articles and the final period.
- Indent a continued bullet line by two spaces, and put no blank line between bullets.
- Wrap each body line at 72 characters. Only a line with a URL can be longer.
- Keep this layout when the history of the repository differs. Only a commitlint rule or a written rule of the repository overrides it.
- This wrap applies only to commit messages. Keep issue, pull request, and release text unwrapped, because GitHub shows its line breaks.

```text
fix(sync): keep local edits when remote is newer

Each sync replaced local files with remote copies, so offline edits were
lost. Compare both versions with their last common state before writing.

Adjust two callers that relied on this behavior:

- Ask before `sync --force` replaces changed files
- Skip backups in nightly jobs, because this comparison already keeps
  both versions

Closes #12
```

## Footers

- Give each issue its own footer: `Fixes #12` for a bug, `Closes #12` for other resolved work, `Refs #12` for an issue that stays open.
- On a PR branch, write only `Refs` footers, because the PR body holds `Closes` or `Fixes`.
- Never invent an issue number.

## Articles

Commit messages and PR titles omit most articles. Only there, this overrides the article rule of the `simplified-technical-english` skill.

- In the header, a PR title, and each bullet, write no `the`, `a`, or `an`.
- In body prose, omit each article that the reader does not need. Make nouns plural, or name them in backticks.
- Never leave a singular noun bare in prose, also after an imperative verb: "Restart the worker", not "Restart worker".
- Keep the active voice. Do not make a sentence passive to remove an article: "The cache kept stale entries", not "Stale entries were kept".

```text
Header:   build: set up pnpm workspace
Not:      build: set up the pnpm workspace
Bullet:   - Skip empty rows in `import`
Not:      - Skip the empty rows in the `import` command
Prose:    The parser dropped trailing commas in nested arrays.
Too many: The parser dropped the trailing comma in a nested array.
Bare:     Parser dropped trailing comma in nested array.
```
