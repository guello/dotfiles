# Mods

`CLAUDE_CODE_PLUGIN_DIRS` loads each mod in this folder in every session. Write a mod in `<name>/`.

## Built-in features only

- Mods do not run in the list of `claude agents`.
- Build a mod only from the features that Claude Code provides: the `$` API, hooks, settings, and key bindings.
- Never wrap, patch, or draw over `claude`, such as with a shell function, a script, or a terminal layer.
- When these features cannot do the request, change nothing. Say so and name the nearest built-in way.

## Module

- Write the module in TypeScript as `hooks/register.ts` with `export const register: Register = on => {...}`.
- `tsc -p` checks every `$` call against the types that the engine writes.
- Type `$` in helpers as `EngineInterface`.
- The `{ text }` that a mod command returns reaches the model.
- For output that Claude must not read, return `{}` and use `$.ui.toast` or `$.ui.log`.
- Set `immediate: true` on a command that must run during a turn without blocking the model.
- Keep the root `tsconfig.json` and add no `.gitignore`. The engine ignores `.claude-plugin/types/` by itself.
- Before you ship a mod, run `tsc -p` and `claude plugin validate`. Run `claude plugin test` only when the mod has tests.

## Tests

- Most mods have no tests. The Tests section of the TypeScript rule applies, also when the `plugin-authoring` skill asks for a test.
- Name each test file for the module it covers. Start it with `tier('user')` and place all its tests in one `describe` with that name.
- Type `on` as `On` and `$` as `Engine` from `claude-code/testing`.
- Place the setup that tests share in `tests/fixtures/`, one export per file.
- Stand-ins for `$` calls return `{ value }`. `$.command.run` needs `origin` and `presentation`.
