# Writing

## Style by text

| Text                                                                                             | Style             |
| ------------------------------------------------------------------------------------------------ | ----------------- |
| Docs, READMEs, chat answers, and commit, PR, issue, release, and review text                     | Full STE          |
| Agent instructions: `AGENTS.md`, `CLAUDE.md`, rules, references, skills, subagents, specs, plans | STE structure     |
| Code comments and JSDoc                                                                          | STE structure     |
| UI copy                                                                                          | `design.md`       |
| Marketing, announcements, essays, and personal writing                                           | `humanizer` skill |

## Full STE

The `simplified-technical-english` skill has the full rules and word list. Load it for long text and to check a word.

- Use only approved words, with their approved meaning and part of speech. Technical names and technical verbs are exempt.
- Use the simple present, past, or future tense, and the active voice. Use the imperative for instructions.
- Use only `can`, `must`, and `will` as helping verbs.
- Write one instruction in each sentence. A procedure sentence has at most 20 words, a description sentence 25, and a paragraph 6 sentences.
- Keep the articles and one word for each meaning. Do not use contractions, semicolons, `-ing` forms, phrasal verbs, or noun clusters over 3 words.
- In commit messages and PR titles, omit the articles that the meaning does not need: `build: set up pnpm workspace`.
- Do not call a word approved before you find it in the word list.

## STE structure

STE structure is full STE without its word rules. An approved replacement word can change the meaning, so use the most exact word: `omit`, not "do not write", and `restate`, not "write again".

- `-ing` forms and phrasal verbs are permitted.
- Write `and` and `then`, not `+` and `->`. A symbol can lose an order.
- A JSDoc summary can stay a fragment, such as `Returns the preset.` or `The allowed scopes.`
- Ignore the word-list advice of `guard-committed-writing.sh` in these files.

## Files

- Never write an em or en dash into a file. Before you return file content, scan it for both.
- Write each markdown paragraph and list item on one line, unless the project has a wrap convention.
- Use sentence-case headings and straight quotes. Do not use decorative emoji, mechanical bold, or bold labels at the start of list items.
