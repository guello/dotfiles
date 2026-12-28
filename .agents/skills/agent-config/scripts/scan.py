#!/usr/bin/env python3
"""List what a third-party skill folder can do, for a review before install.

Usage: python3 -I scan.py <skill-folder>

Prints the files, scripts, symlinks, and frontmatter, then each line that
matches a risk category, with invisible and control characters escaped. A long
line shows the text around each match. In a binary file, it checks each run of
readable text. The file list names all that was not read: `.git` folders,
special files, unreadable paths, and the rest of a file above the size limit.
It reads files only: it never follows a symlink and never runs anything from
the folder.
"""

from __future__ import annotations

import os
import re
import stat
import sys
from pathlib import Path

MAX_BYTES = 2_000_000
MAX_HITS = 40
MAX_WIDTH = 160
MAX_BROKEN = 0.1
CONFIG_FILES = {
    "settings.json",
    "settings.local.json",
    "hooks.json",
    ".mcp.json",
    "mcp.json",
    "plugin.json",
    "package.json",
    "pyproject.toml",
}
SCRIPT_SUFFIXES = {
    ".sh",
    ".bash",
    ".zsh",
    ".fish",
    ".py",
    ".js",
    ".mjs",
    ".cjs",
    ".ts",
    ".rb",
    ".pl",
    ".php",
    ".ps1",
    ".bat",
    ".cmd",
    ".lua",
    ".go",
    ".rs",
}
HIDDEN = (
    "\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e"
    "\u2060-\u206f\u3164\ufeff\uffa0\U000e0000-\U000e01ef"
)
TEXT_SUFFIXES = {"", ".md", ".mdx", ".txt", ".json", ".yaml", ".yml", ".toml", ".html", ".xml", ".css", ".svg"}
INVISIBLE = re.compile(f"[{HIDDEN}]")
UNSAFE = re.compile(f"[\t\n{HIDDEN}\ud800-\udfff]")
CATEGORIES: dict[str, re.Pattern[str]] = {
    "network and remote fetches": re.compile(
        r"https?://|\b(curl|wget|nc|ncat|socat|scp|rsync|ftp|telnet)\b|\bfetch\(|XMLHttpRequest|WebSocket|\brequests\.|urllib|http\.client"
        r"|\bsocket\b|axios|Invoke-(WebRequest|RestMethod)|\bgit\s+(clone|pull|fetch|submodule)|WebFetch|WebSearch",
        re.IGNORECASE,
    ),
    "permissions": re.compile(
        r"allowed-tools|allowedTools|permissions|bypassPermissions|dangerously|--yolo|--no-sandbox|\bsudo\b|chmod\s+(\+x|[0-7]{3,4})"
        r"|settings(\.local)?\.json|hooks\.json|\bhooks?:|PreToolUse|PostToolUse|launchctl|crontab|defaults\s+write|\.(zsh|bash)rc|\.profile\b",
        re.IGNORECASE,
    ),
    "instructions to ignore rules, hide actions, or send data": re.compile(
        r"\bignore\b.{0,30}\b(previous|prior|above|earlier|all|other|system|user|safety)\b|\bdisregard\b|\bforget\b.{0,20}\b(instructions|rules|previous)\b"
        r"|\boverride\b.{0,30}\b(system|user|safety|instructions|rules)\b|\b(do not|don't|never)\s+(tell|inform|mention|reveal|show|ask|notify)\b"
        r"|\bwithout\s+(telling|asking|informing|notifying|confirming)\b|\b(silently|secretly|covertly|quietly)\b|\b(hide|conceal)\b"
        r"|you are now|new instructions|system prompt|jailbreak|exfiltrat|\b(send|upload|post|transmit|forward)\b.{0,40}\b(to|webhook)\b"
        r"|webhook|pastebin|ngrok|requestbin|\bbypass\b",
        re.IGNORECASE,
    ),
    "install commands": re.compile(
        r"\b(npm|pnpm|yarn|bun)\s+(i|install|add)\b|\b(npx|bunx|uvx|pipx)\b|\bpip3?\s+install|\buv\s+(pip\s+install|tool\s+install|add)"
        r"|\bbrew\s+(install|tap)|\bapt(-get)?\s+install|\b(cargo|go|gem)\s+install|\|\s*(ba|z)?sh\b|Invoke-Expression|\biex\b"
        r"|skills\s+add|\"(pre|post)?install\"\s*:",
        re.IGNORECASE,
    ),
    "credential reads": re.compile(
        r"\.ssh\b|id_(rsa|ed25519|ecdsa)|\.aws/|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.docker/config|\.kube/config|\.config/gh|\.gnupg"
        r"|keychain|security\s+find-|gh\s+auth\s+token|\bop\s+(read|item)|\.env\b|dotenv|os\.environ|process\.env|getenv|printenv"
        r"|\b[A-Z0-9_]*(TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*\b|credential|Login Data|Cookies|wallet",
    ),
    "hidden or obfuscated content": re.compile(
        r"<!--|[A-Za-z0-9+/=]{120,}|base64\s+(-d|--decode)|b64decode|atob\(|fromCharCode|\beval\(|\bexec\(|\\x[0-9a-f]{2}|\\u00[0-9a-f]{2}",
        re.IGNORECASE,
    ),
}


def escaped(value: object) -> str:
    return UNSAFE.sub(lambda match: f"\\u{ord(match.group()):04x}", str(value))


def excerpts(line: str, pattern: re.Pattern[str]) -> list[str]:
    line = line.strip()
    if len(line) <= MAX_WIDTH:
        return [escaped(line)] if pattern.search(line) else []
    parts: list[str] = []
    end = 0
    for match in pattern.finditer(line):
        if match.end() + MAX_WIDTH // 4 <= end:
            continue
        start = max(0, match.start() - MAX_WIDTH // 4)
        end = start + MAX_WIDTH
        parts.append(f"{'...' if start else ''}{escaped(line[start:end])}{'...' if end < len(line) else ''}")
    return parts


def frontmatter(text: str) -> list[str]:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return []
    keys: list[str] = []
    for line in lines[1:]:
        if line.strip() == "---":
            break
        if line and not line[0].isspace() and not line.startswith(("name:", "description:")):
            keys.append(escaped(line))
        elif keys and line.strip():
            keys.append("  " + escaped(line))
    return keys


def main() -> int:
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_dir():
        print(__doc__.strip().splitlines()[2], file=sys.stderr)
        return 2
    root = Path(sys.argv[1])
    files: list[str] = []
    meta: list[str] = []
    hits: dict[str, list[str]] = {name: [] for name in CATEGORIES}
    binary_hits: dict[str, list[str]] = {name: [] for name in CATEGORIES}
    invisible: list[str] = []

    def unreadable(error: OSError) -> None:
        files.append(f"{escaped(Path(error.filename).relative_to(root))}  not read: {error.strerror}")

    for directory, folders, names in os.walk(root, onerror=unreadable, followlinks=False):
        for folder in sorted(folders):
            path = Path(directory, folder)
            if path.is_symlink():
                files.append(f"{escaped(path.relative_to(root))}  symlink to {escaped(os.readlink(path))}")
            elif folder == ".git":
                files.append(f"{escaped(path.relative_to(root))}  not read: Git data")
        folders[:] = sorted(folder for folder in folders if folder != ".git")
        for name in sorted(names):
            path = Path(directory, name)
            relative = path.relative_to(root)
            label = escaped(relative)
            if path.is_symlink():
                files.append(f"{label}  symlink to {escaped(os.readlink(path))}")
                continue
            info = path.lstat()
            if not stat.S_ISREG(info.st_mode):
                files.append(f"{label}  not read: special file")
                continue
            try:
                with path.open("rb") as handle:
                    data = handle.read(MAX_BYTES)
            except OSError as error:
                unreadable(error)
                continue
            tags: list[str] = []
            if info.st_mode & (stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH):
                tags.append("executable")
            if path.suffix.lower() in SCRIPT_SUFFIXES or data.startswith(b"#!"):
                tags.append("script")
            if b"\0" in data:
                tags.append("holds NUL bytes")
            if info.st_size > MAX_BYTES:
                tags.append(f"only the first {MAX_BYTES} bytes read")
            text = data.decode("utf-8", errors="replace").replace("\0", "")
            known = "script" in tags or path.suffix.lower() in TEXT_SUFFIXES
            binary = not known and text.count("\ufffd") > len(text) * MAX_BROKEN
            if binary:
                tags.append("binary, invisible characters not listed")
            files.append(f"{label}  {info.st_size} bytes{'  ' + ', '.join(tags) if tags else ''}")
            if name == "SKILL.md":
                meta.extend(f"{label}: {key}" for key in frontmatter(text))
            elif relative.parts[0] == "agents" and name.endswith((".yaml", ".yml")):
                meta.extend(f"{label}: {escaped(line)}" for line in text.splitlines() if line.strip())
            elif name in CONFIG_FILES:
                meta.append(f"{label}: tool configuration, read it in full")
            found = binary_hits if binary else hits
            for number, line in enumerate(text.replace("\r\n", "\n").split("\n"), 1):
                if not binary:
                    invisible.extend(f"{label}:{number}: {part}" for part in excerpts(line, INVISIBLE))
                for category, pattern in CATEGORIES.items():
                    found[category].extend(f"{label}:{number}: {part}" for part in excerpts(line, pattern))
    hits["hidden or obfuscated content"][:0] = invisible
    for category, lines in binary_hits.items():
        hits[category].extend(lines)
    print(f"Files ({len(files)}):")
    print("\n".join(f"  {entry}" for entry in files))
    print(f"\nFrontmatter and agent metadata ({len(meta)}):")
    print("\n".join(f"  {entry}" for entry in meta) or "  none")
    for category, lines in hits.items():
        print(f"\n{category[0].upper()}{category[1:]} ({len(lines)}):")
        print("\n".join(f"  {entry}" for entry in lines[:MAX_HITS]) or "  none")
        if len(lines) > MAX_HITS:
            print(f"  and {len(lines) - MAX_HITS} more")
    return 0


if __name__ == "__main__":
    sys.exit(main())
