# Sentry issues, events, and API

Use the `sentry` CLI and avoid the MCP server unless explicitly asked.

## Targets and auth

- The CLI reads organization and project from `SENTRY_ORG` and `SENTRY_PROJECT`, `.sentryclirc`, a DSN in the source or `.env` files, or the folder name.
- When it cannot find the target, pass `<org>/<project>` as the first argument.
- When a command returns an auth error, ask to run `! sentry auth login`.

## Commands

- Add `--json` to parse the output and `--fields` to select fields.
- Find issues with `sentry issue list`. Read one with `sentry issue view <issue>`.
- Read multiple events with `sentry issue events <issue> --full` or one with `sentry event view <issue> [<event-id>]`.
- For an endpoint with no command, use `sentry api <endpoint>`.
- Before using an unverified flag, run `sentry <command> --help`.

## Permissions

- Read commands and `sentry api` without `-X` are always allowed.
- A command changing Sentry data needs explicit approval.
- Writes include `sentry issue resolve`, `unresolve`, `archive`, `merge`, `link`, `unlink`, and `sentry api -X` with any method but GET.
- Before a `sentry api -X` write, verify it with `--dry-run`.
- Run `sentry issue explain` and `sentry issue plan` only on an explicit ask.
