# Pi

Settings and extensions for [Pi](https://pi.dev), a minimal agent for the terminal. Claude Code starts it through the [`claude-pi`](../../.agents/skills/claude-pi) skill to run other models, in tabs of [Rex](https://www.superlogical.com/rex). You can also run `pi` by hand: it has the same skills, memory, and permissions.

## Setup

Install the packages used by the extensions:

```sh
pnpm -C ~/.pi/agent install
```

## What is inside

- **[settings.json](settings.json)**: the models, the compaction, and the Pi packages.
- **[keybindings.json](keybindings.json)**: the custom key bindings.
- **[extensions](extensions)**: the local extensions below.
- **[lib](lib)**: the code that the extensions and their tests share.

Git ignores all other files here, such as sessions and logins. To track a new file, add it to [`.gitignore`](.gitignore).

## Extensions

| Extension                                              | What it does                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| [`ask-user-question`](extensions/ask-user-question.ts) | Lets the agent ask with choices, and stops a question at the end of a message                   |
| [`guards`](extensions/guards)                          | Runs the shared hooks and applies the permissions of [Claude Code](../../.claude/settings.json) |
| [`inbox`](extensions/inbox)                            | Shows the progress of each open session to `claude-pi`, and takes messages from other sessions  |
| [`memory`](extensions/memory)                          | Loads the shared memory of the project and synchronizes it                                      |
| [`name-session`](extensions/name-session)              | Gives each session a short name                                                                 |
| [`router`](extensions/router)                          | Adds the model `router/auto`, the default, which picks a model and effort for each task         |
| [`web-fetch`](extensions/web-fetch)                    | Reads a public web page, PDF, or JSON file                                                      |

## The router

`router/auto` rates each prompt as small, standard, or hard with a small decision model. Then it uses the first service with quota left: GitHub Copilot, the Claude API, then OpenRouter. A hard task goes to the Claude API first.

- It uses Copilot until 90% of the month is used, and OpenRouter until $20. It uses the Claude API until Pi spent the $100 of monthly API credits of Claude Max. The limits are in [`claude_pi.py`](../../.agents/skills/claude-pi/scripts/claude_pi.py).
- A session keeps its model, because a switch reads the whole context again at full price. Only a harder prompt or a used quota changes it.
- The models and efforts are in the `ROUTES` table of [`router/index.ts`](extensions/router/index.ts).

## Tests

```sh
pnpm -C ~/.pi/agent test
```
