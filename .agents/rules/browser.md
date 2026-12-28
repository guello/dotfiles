# Real-browser work

## Tool

- Use the `agent-browser` CLI for browser work, also when `claude-in-chrome` is loaded.
- Use `claude-in-chrome` only when the user asks or the task needs state in the user's own Chrome profile.
- Test the running application with its real data. Never create a throwaway page, mock route, auth bypass, or ad-hoc preview server.
- Call it as `agent-browser`, not `npx agent-browser`. Install and update it through Homebrew, never `npm i -g`.
- Never run `agent-browser install`, even when its Chrome warning tells you to. `~/.config/agent-browser/config.json`, linked from `~/.agent-browser/config.json`, pins Google Chrome, which updates itself.
- When the CLI is missing or fails `--version`, repair it yourself per Repair and rerun. Hand the reinstall to the user only when blocked.

## Flow

- Reuse the dev server and port already running. Find it in the terminal, open tabs, or project config.
- Run `agent-browser skills get core` before the first browser command, and name the session as it says.
- For each changed screen, examine one after screenshot yourself. For a visual change, examine one before screenshot too.
- Send the screenshots to the user with the report through the harness's file tool, else give their paths.
- Run headless and drop `--headed` even when a skill's own example passes it, `next-dev-loop` included. The one exception is a visible window for a login that only the user can do.

## Session cleanup

- Close every launched session in the same turn that finishes with it, including on failure.
- Never hold a session open across a handoff, a blocked task, or a later turn, except while the user does that login. When a script drives the CLI, close in a trap.
- After a failed, timed-out, or uncertain run, close only that named session.
- Run `agent-browser close --all` only when no other browser work is active.
- When a session died and its Chrome still runs, follow Orphaned Chrome.

## Authentication

- For a page behind login, follow the Authentication ladder with the project's documented profile and login URL.
- When the profile or login URL is missing, look for it in `agent-browser auth list` and the project docs, then ask. Never guess the account.
- Never put a password on the command line.

## Repair

- A binary that fails `agent-browser --version` counts as broken. Reinstall with `brew reinstall agent-browser`.
- When an npm global is present, run `NODENV_VERSION=<version> npm uninstall -g agent-browser` for every Node version that has one.
- Then run `nodenv rehash`. A dead shim keeps shadowing the Homebrew binary.

## Extensions

- Google Chrome ignores `--extension`. For an unpacked extension, run that session with `--executable-path` set to a Chrome for Testing build.

## Orphaned Chrome

- A killed daemon leaves its headless Chrome running with parent `1`.
- `agent-browser session list`, `agent-browser close --all`, and `agent-browser doctor` do not see that Chrome.
- Find it with `pgrep -fl agent-browser-chrome-`. Stop each such PID with parent `1` by PID, only when no other browser work is active.

## Authentication ladder

The vault may fill credentials because the model never sees the secret. Use this order before reporting a block:

1. Launch headless with `--restore <profile>`.
2. Under `--json`, `data.lifecycle.restoreStatus` reports `loaded` when the saved session is live, and `missing` or `loaded_but_invalid` when a login is due.
3. When the login page appears, run `agent-browser auth login <profile>`.
4. When `agent-browser auth list` lacks the profile, print the command below with project values filled in and stop for the user to enter the password.
5. For SSO or magic links the vault cannot script, have the user log in once, save state to a gitignored file, and relaunch with `--state`.
6. A read-only Chrome profile snapshot is the last fallback and goes stale with Chrome's session.
7. `--headed` takes focus, so use it only for the user's own action: relaunch with `--headed --restore`, wait for the user, then rerun headless.

```sh
read -rs PW && printf '%s' "$PW" | agent-browser auth save <profile> --url <login-url> --username <test-user> --password-stdin && unset PW
```

Set `AGENT_BROWSER_ENCRYPTION_KEY` before saving or loading `--state` files.
