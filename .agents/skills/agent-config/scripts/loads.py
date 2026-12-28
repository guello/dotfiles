#!/usr/bin/env python3
"""Show which instruction files and skills each installed harness loads in a folder.

Usage: loads.py [FOLDER] [--tools claude-code,codex,pi] [--json]

Each tool builds its own prompt for the folder and reports it. No model runs, so
the check is free. Claude Code gives the token count of each file. For the other
tools, the count is the estimate of count_tokens.py. A file that loads only when
the agent opens a file near it does not show, so run the script again from that
folder. The safe mode of the calling session has no effect. Exit 0 with a report,
2 when no tool is installed or FOLDER is missing.

The tools start in FOLDER. Hooks and MCP servers are off in Claude Code, and
extensions are off in Pi, but other project settings still apply. Run it only in a
folder that you trust, never in the clone of a third-party skill.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from count_tokens import estimate

PI_EXTENSION = """import { writeFileSync } from 'node:fs'

export default function (pi) {
  pi.on('session_start', (_event, ctx) => {
    writeFileSync(new URL('prompt.txt', import.meta.url), ctx.getSystemPrompt())
    process.exit(0)
  })
}
"""
SWITCHES = {"CLAUDE_CODE_SAFE_MODE", "CLAUDE_CODE_DISABLE_CLAUDE_MDS"}
CANDIDATES = ("AGENTS.override.md", "AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "TEAM_GUIDE.md")


def reason(stderr: str, code: int) -> str:
    lines = [line.strip() for line in stderr.splitlines() if line.strip()]
    return next((line for line in lines if "rror" in line), lines[-1] if lines else f"exit {code}")


def execute(command: list[str], folder: Path) -> str:
    env = {name: value for name, value in os.environ.items() if name not in SWITCHES}
    done = subprocess.run(
        command, cwd=folder, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=120, env=env
    )
    if not done.stdout.strip():
        raise RuntimeError(reason(done.stderr, done.returncode))
    return done.stdout


def claude_code(folder: Path) -> tuple[list[tuple[str, str]], list[str]]:
    output = json.loads(
        execute(
            [
                "claude",
                "-p",
                "--no-session-persistence",
                "--strict-mcp-config",
                "--settings",
                '{"disableAllHooks": true}',
                "--output-format",
                "json",
                "/context",
            ],
            folder,
        )
    )
    events = output if isinstance(output, list) else [output]
    text = next(event["result"] for event in events if event.get("type") == "result")
    section = text.split("### Memory Files", 1)[1].split("\n### ", 1)[0] if "### Memory Files" in text else ""
    files = [
        (path, tokens)
        for _, path, tokens in re.findall(r"^\| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \|$", section, re.MULTILINE)
        if "/" in path
    ]
    section = text.split("### Skills", 1)[1].split("\n### ", 1)[0] if "### Skills" in text else ""
    skills = [
        name
        for name, source in re.findall(r"^\| ([^|]+?) \| ([^|]+?) \|", section, re.MULTILINE)
        if source not in {"Source", "Built-in"} and not name.startswith("-")
    ]
    return files, skills


def codex(folder: Path) -> tuple[list[tuple[str, str]], list[str]]:
    messages = json.loads(execute(["codex", "debug", "prompt-input", "check"], folder))
    texts = [
        part.get("text", "")
        for message in messages
        if isinstance(message, dict)
        for part in message.get("content") or []
        if isinstance(part, dict)
    ]
    prompt = "\n".join(texts)
    home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    files = []
    for base in [home, *reversed(folder.parents), folder]:
        for name in CANDIDATES:
            path = base / name
            body = path.read_text(encoding="utf-8", errors="replace").strip() if path.is_file() else ""
            if body and body in prompt:
                files.append((str(path), f"~{estimate(body)}"))
                break
    return files, re.findall(r"^- ([\w:-]+): .*\(file: [^)]*SKILL\.md\)$", prompt, re.MULTILINE)


def pi(folder: Path) -> tuple[list[tuple[str, str]], list[str]]:
    with tempfile.TemporaryDirectory() as scratch:
        extension = Path(scratch) / "prompt.mjs"
        extension.write_text(PI_EXTENSION, encoding="utf-8")
        answer = Path(scratch) / "prompt.txt"
        done = subprocess.run(
            ["pi", "--mode", "rpc", "--no-session", "--no-mcp", "--no-extensions", "-e", str(extension)],
            cwd=folder,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=120,
        )
        if not answer.is_file():
            raise RuntimeError(reason(done.stderr, done.returncode))
        prompt = answer.read_text(encoding="utf-8")
    files = [
        (path, f"~{estimate(body)}")
        for path, body in re.findall(
            r'<project_instructions path="([^"]+)">\n(.*?)\n</project_instructions>', prompt, re.DOTALL
        )
    ]
    return files, re.findall(r"<skill>\s*<name>([^<]+)</name>", prompt)


HARNESSES = {"claude-code": ("claude", claude_code), "codex": ("codex", codex), "pi": ("pi", pi)}


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Show which instruction files and skills each installed harness loads in a folder."
    )
    parser.add_argument("folder", nargs="?", default=".")
    parser.add_argument(
        "--tools", default="", help=f"tools to ask, from {', '.join(HARNESSES)}; default: each installed tool"
    )
    parser.add_argument("--json", action="store_true", help="emit JSON")
    options = parser.parse_args()
    folder = Path(options.folder).resolve()
    tools = [tool for tool in options.tools.split(",") if tool in HARNESSES] or list(HARNESSES)
    installed = [tool for tool in tools if shutil.which(HARNESSES[tool][0])]
    if not folder.is_dir() or not installed:
        print(
            "loads.py: " + ("no supported tool is installed." if folder.is_dir() else f"{folder} is not a folder."),
            file=sys.stderr,
        )
        return 2
    report: dict[str, dict[str, object]] = {}
    for tool in installed:
        try:
            files, skills = HARNESSES[tool][1](folder)
            report[tool] = {"files": files, "skills": skills}
        except (
            OSError,
            RuntimeError,
            subprocess.TimeoutExpired,
            ValueError,
            KeyError,
            IndexError,
            StopIteration,
        ) as error:
            report[tool] = {"error": str(error).splitlines()[0][:200] if str(error) else type(error).__name__}
    if options.json:
        print(json.dumps(report, indent=2))
        return 0
    for tool in tools:
        if tool not in report:
            print(f"{tool}: not installed")
        elif "error" in report[tool]:
            print(f"{tool}: no answer, {report[tool]['error']}")
        else:
            print(f"{tool}:")
            for path, tokens in report[tool]["files"]:
                print(f"  {path}  {tokens} tokens")
            if not report[tool]["files"]:
                print("  no instruction file")
            print(f"  skills: {', '.join(report[tool]['skills']) or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
