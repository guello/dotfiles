# Sentry issues, events, and API

Use the `sentry` CLI and avoid the MCP server unless explicitly asked.

- When a command returns an auth error, ask to run `! sentry auth login`.
- Each write needs explicit approval: `sentry issue resolve`, `unresolve`, `archive`, `merge`, `link`, `unlink`, and `sentry api -X` with any method but GET.
- Before a `sentry api -X` write, verify it with `--dry-run`.
- Run `sentry issue explain` and `sentry issue plan` only on an explicit ask.
