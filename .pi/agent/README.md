# Pi

Settings and extensions for [Pi](https://pi.dev), a minimal agent for the terminal. Claude Code starts it through the [`relay`](../../.agents/skills/relay) skill to run other models, with no window or in a tab of [Rex](https://www.superlogical.com/rex). You can also run `pi` by hand: it has the same skills, memory, and permissions.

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
| [`memory`](extensions/memory)                          | Loads the shared memory of the project and synchronizes it                                      |
| [`name-session`](extensions/name-session)              | Gives each session a short name                                                                 |
| [`web-fetch`](extensions/web-fetch)                    | Reads a public web page, PDF, or JSON file                                                      |

## Tests

```sh
pnpm -C ~/.pi/agent test
```
