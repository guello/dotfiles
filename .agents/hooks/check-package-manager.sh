#!/bin/sh
#
# PreToolUse (Bash): block a package manager command in a repository whose lockfile
# belongs to another manager, because it can reinstall node_modules in another
# layout and write a second lockfile. Global installs, registry lookups, read-only
# commands, and folders with no lockfile or two lockfiles pass. Any failure exits 0.

set -u

case ":$PATH:" in
  *":${HOMEBREW_PREFIX:-/opt/homebrew}/bin:"*) ;;
  *) PATH="${HOMEBREW_PREFIX:-/opt/homebrew}/bin:/usr/local/bin:$PATH" ;;
esac

payload="$(cat)" || exit 0
cmd="$(printf '%s' "$payload" | jq -r '.tool_input.command // "" | tostring' 2>/dev/null)" || exit 0

case "$cmd" in
  *npm* | *yarn* | *bun*) ;;
  *) exit 0 ;;
esac

cwd="$(printf '%s' "$payload" | jq -r '.cwd // "" | tostring' 2>/dev/null)" || exit 0

reason="$(HOOK_CMD="$cmd" HOOK_CWD="${cwd:-$PWD}" python3 -I -c '
import os
import shlex

LOCKS = {"pnpm-lock.yaml": "pnpm", "package-lock.json": "npm", "npm-shrinkwrap.json": "npm", "yarn.lock": "yarn", "bun.lock": "bun", "bun.lockb": "bun"}
MANAGERS = set(LOCKS.values())
WRAPPERS = {"sudo", "env", "time", "command", "exec", "corepack", "nice", "nohup"}
NEUTRAL = {"view", "info", "show", "search", "help", "config", "whoami", "login", "logout", "ping", "dlx", "create", "init", "store", "cache", "completion", "setup", "self-update", "doctor", "bin", "root", "prefix", "env", "ls", "list", "outdated", "audit", "pkg", "why", "explain", "pack", "publish"}
PASS_FLAGS = {"-g", "--global", "-v", "--version", "-h", "--help"}
DIR_FLAGS = {"-C", "--dir", "--prefix", "--cwd"}
BUN_INSTALLS = {"install", "i", "add", "a", "remove", "rm", "update", "link"}
SEPARATORS = {"&&", "||", ";", "|", "&", "(", ")", "{", "}"}


def owners(start):
    folder = os.path.abspath(start)
    while True:
        found = {name for name in LOCKS if os.path.isfile(os.path.join(folder, name))}
        if found or os.path.exists(os.path.join(folder, ".git")) or os.path.dirname(folder) == folder:
            return found
        folder = os.path.dirname(folder)


def resolve(base, path):
    path = os.path.expandvars(path)
    if base is None or "$" in path or "`" in path:
        return None
    return os.path.join(base, os.path.expanduser(path))


def check(words, folder):
    while words and (words[0] in WRAPPERS or ("=" in words[0] and not words[0].startswith("-"))):
        words = words[1:]
    if not words:
        return None, folder
    head = os.path.basename(words[0])
    if head == "cd":
        return None, resolve(folder, words[1]) if len(words) > 1 else None
    if head not in MANAGERS or folder is None:
        return None, folder
    args, target, command, skip = words[1:], folder, None, False
    if PASS_FLAGS & set(args):
        return None, folder
    for index, arg in enumerate(args):
        if skip:
            skip = False
        elif arg in DIR_FLAGS:
            target, skip = resolve(folder, args[index + 1]) if index + 1 < len(args) else None, True
        elif arg.split("=")[0] in DIR_FLAGS:
            target = resolve(folder, arg.split("=", 1)[1])
        elif not arg.startswith("-") and command is None:
            command = arg
    if target is None or command in NEUTRAL or (head == "bun" and command not in BUN_INSTALLS):
        return None, folder
    found = owners(target)
    if len({LOCKS[name] for name in found}) != 1 or LOCKS[next(iter(found))] == head:
        return None, folder
    name = sorted(found)[0]
    return f"This repository uses {LOCKS[name]} ({name}). Run the command with {LOCKS[name]}, not {head}.", folder


lexer = shlex.shlex(os.environ["HOOK_CMD"].replace("\n", " ; "), posix=True, punctuation_chars=True)
lexer.whitespace_split = True
folder, words = os.environ["HOOK_CWD"], []
for token in [*lexer, ";"]:
    if token.startswith("<<"):
        break
    if token not in SEPARATORS:
        words.append(token)
        continue
    reason, folder = check(words, folder)
    if reason:
        print(reason)
        break
    words = []
else:
    reason, folder = check(words, folder)
    if reason:
        print(reason)
' 2>/dev/null)" || exit 0

[ -n "$reason" ] || exit 0
printf '%s\n' "$reason" >&2
exit 2
