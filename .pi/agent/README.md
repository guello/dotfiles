# Pi

Settings and extensions for [Pi](https://pi.dev), a minimal agent for the terminal. Claude Code starts it through the [`claude-pi`](../../.agents/skills/claude-pi) skill or the [`pi`](../../.claude/mods/pi) mod to run other models. You can also run `pi` by hand: it has the same skills, memory, and permissions.

## Setup

Install the packages used by the extensions:

```sh
pnpm -C ~/.pi/agent install
```

## What is inside

- **[settings.json](settings.json)**: the models, the compaction, and the Pi packages.
- **[router.json](router.json)**: the services, models, and monthly limits of the router. [router.schema.json](router.schema.json) describes its fields.
- **[keybindings.json](keybindings.json)**: the custom key bindings.
- **[extensions](extensions)**: the local extensions below.
- **[lib](lib)**: the code that the extensions and their tests share.

Git ignores all other files here, such as sessions and logins. To track a new file, add it to [`.gitignore`](.gitignore).

## Extensions

| Extension                                              | What it does                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| [`ask-user-question`](extensions/ask-user-question.ts) | Lets the agent ask with choices, and stops a question at the end of a message                   |
| [`guards`](extensions/guards)                          | Runs the shared hooks and applies the permissions of [Claude Code](../../.claude/settings.json) |
| [`inbox`](extensions/inbox)                            | Shows the status of each open session to `claude-pi`, and takes messages from other sessions    |
| [`memory`](extensions/memory)                          | Loads the shared memory of the project and synchronizes it                                      |
| [`name-session`](extensions/name-session)              | Gives each session a short name                                                                 |
| [`router`](extensions/router)                          | Adds the models `router/auto`, the default, and `router/review`                                 |
| [`web-fetch`](extensions/web-fetch)                    | Reads a public web page, PDF, or JSON file                                                      |

## The router

`router/auto` rates each prompt as small, standard, or hard with a small decision model. Then it uses the first service in [`router.json`](router.json) with quota left. A hard task goes to the Claude API first.

`router/review` is for a second opinion on the work of Claude. It always uses the `high` model, and never the Claude API.

- `limit` stops the use of a service for the rest of the month. GitHub reports the `percent` of Copilot. [`claude_pi.py`](../../.agents/skills/claude-pi/scripts/claude_pi.py) adds up the `usd` of the others from the Pi sessions on this Mac.
- The limit of the Claude API is the $100 of monthly API credits of Claude Max.
- A model that you select in `/model` has no limit.
- When the login of a service fails or its quota is used, the router uses the next service and shows a warning. The next service can be paid per use. A model that you select shows its error and stops.
- A session keeps its model, because a switch reads the whole context again at full price. Only a harder prompt, a used quota, or a failed login changes it.
- `models` holds one `model:effort` for each level: `low` for small tasks, `default` for standard tasks, and `high` for hard tasks. A missing level uses `default`.

## Tests

```sh
pnpm -C ~/.pi/agent test
```
