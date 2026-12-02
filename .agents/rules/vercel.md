# Vercel deployments, logs, and API

Use the `vercel` CLI and avoid the Vercel MCP server unless explicitly asked.

## Targets and auth

- When the project lists `vercel` in its dependencies, run that version. Otherwise run the global `vercel`.
- The CLI reads the project from `.vercel/project.json`. Without a link, pass `--scope <team>` and a project name or deployment URL.
- When a command returns an auth error, ask to run `! vercel login`.

## Commands

- Add `--json` when the command supports it and filter with `jq`. Add `--raw` to `vercel api` for compact JSON.
- Read logs with `vercel logs --json`, a `--since` window, and a `--query` filter such as `'level:error'` or `'httpStatus >= 500'`.
- List deployments with `vercel list`. Read one with `vercel inspect <url-or-id>`.
- Read aliases, domains, projects, and env var names with `vercel alias ls`, `vercel domains ls`, `vercel project ls`, and `vercel env ls`.
- For an endpoint with no command, use `vercel api <endpoint>`. Find endpoints with `vercel api list`.
- For Vercel docs, use the `context7` MCP.
- Before using an unverified flag, run `vercel <command> --help`.

## Permissions

- Read commands and `vercel api` GET requests are always allowed.
- A command that changes Vercel state or writes secrets needs explicit approval.
- Write commands include `deploy`, `redeploy`, `promote`, `rollback`, `remove`, `alias set`, `domains add`, `env add`, `env rm`, `env pull`, and `pull`.
- A `vercel api` request is a write when `-X` sets a method other than GET.
- A `vercel api` request with a body from `-F`, `-f`, or `--input` uses POST and is also a write.
- Never print or decrypt environment values.
