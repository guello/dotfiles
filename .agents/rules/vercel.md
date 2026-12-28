# Vercel deployments, logs, and API

Use the `vercel` CLI and avoid the Vercel MCP server unless explicitly asked.

## Targets and auth

- When the project lists `vercel` in its dependencies, run that version. Otherwise run the global `vercel`.
- When a command returns an auth error, ask to run `! vercel login`.

## Commands

- Read logs with `vercel logs --json`, a `--since` window, and a `--query` filter such as `'level:error'`.
- Filter by status on the `requests` source: `vercel logs requests --query 'httpStatus >= 500'`.
- For Vercel docs, run `vercel docs search "<query>"`, then `vercel docs inspect <page>`.

## Permissions

- A command that changes Vercel state or writes secrets needs explicit approval.
- Write commands include `deploy`, `redeploy`, `promote`, `rollback`, `remove`, `alias set`, `domains add`, `env add`, `env rm`, `env pull`, and `pull`.
- A `vercel api` request is a write when `-X` sets a method other than GET, or when `-F`, `-f`, or `--input` sends a body.
- Never print or decrypt environment values. `vercel env list --json` prints them.
