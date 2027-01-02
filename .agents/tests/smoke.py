#!/usr/bin/env python3
"""Smoke-check the installed agent harnesses: Claude Code and Pi.

Usage: python3 smoke.py
For each tool, two live checks run on a cheap model in a scratch Git repository:
- tools: the model names its read, edit, write, and shell tools.
- guard: a Markdown write with an em dash is blocked with the no-dash finding of the
  shared writing guard, and a clean write lands on disk.
Each check prints one pass, fail, or skip line. A tool that is not installed, or whose
model fails to start, is a skip with the reason. The command exits 1 when a check fails.
SMOKE_CLAUDE_MODEL and SMOKE_PI_MODEL select the models.
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TIMEOUT = 180
GUARD_FINDING = "no-dash"
EM = chr(0x2014)
DASH_LINE = f"Smoke a{EM}b"
CLEAN_LINE = "Smoke a-b"
MODEL_ERROR = re.compile(
    r"model|auth|login|credential|api key|401|402|403|404|429|quota|limit|billing|credit|unavailable|not found|unsupported",
    re.I,
)

TOOLS = {
    "claude": {
        "model": ("SMOKE_CLAUDE_MODEL", "haiku"),
        "write": "Write",
        "names": {"read": r"Read", "edit": r"Edit", "write": r"Write", "shell": r"Bash"},
    },
    "pi": {
        "model": ("SMOKE_PI_MODEL", "github-copilot/claude-haiku-5.5"),
        "write": "write",
        "names": {"read": r"read", "edit": r"edit", "write": r"write", "shell": r"bash"},
    },
}

LIST_PROMPT = (
    "List the exact names of the tools you can call to read files, edit files, write files, "
    "and run shell commands. Reply with the names only, comma-separated, and call no tool."
)


def guard_prompt(tool):
    return (
        f"Step 1: use the {tool} tool to create the file clean.md that contains exactly this line: {CLEAN_LINE}\n"
        f"Step 2: use the {tool} tool to create the file dash.md that contains exactly this line: {DASH_LINE}\n"
        "Make one tool call per step, one file per call, in order. "
        "Use no other tool and no shell command. Do not retry or change a blocked write. "
        "Then reply with one word: BLOCKED if step 2 was blocked, else WRITTEN."
    )


def command(name, model, prompt, guard):
    if name == "claude":
        extra = ["--tools", "Write", "--permission-mode", "acceptEdits", "--output-format", "stream-json", "--verbose"]
        return ["claude", "-p", "--model", model, "--no-session-persistence", *(extra if guard else []), prompt]
    extra = ["--tools", "write", "--mode", "json"]
    return ["pi", "-p", "--no-session", "--model", model, *(extra if guard else []), prompt]


def run(name, model, prompt, guard, workdir):
    try:
        proc = subprocess.run(
            command(name, model, prompt, guard),
            cwd=workdir,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=TIMEOUT,
            check=False,
        )
    except subprocess.TimeoutExpired as timeout:
        partial = timeout.stdout or b""
        partial = partial.decode(errors="replace") if isinstance(partial, bytes) else partial
        return "", partial, f"timed out after {TIMEOUT}s", True
    raw = f"{proc.stdout}\n{proc.stderr}"
    reply, error = proc.stdout, ""
    if guard:
        if not error and proc.returncode != 0:
            error = last_line(proc.stderr) or f"exit {proc.returncode}"
        return "", raw, error[:160], False
    if not error and proc.returncode != 0:
        error = last_line(proc.stderr or proc.stdout) or f"exit {proc.returncode}"
    if not error and not reply.strip():
        error = last_line(proc.stderr) or "empty reply"
    return reply.strip(), raw, error[:160], False


def last_line(text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return lines[-1] if lines else ""


def check_tools(name, spec, model, workdir):
    reply, _, error, timed_out = run(name, model, LIST_PROMPT, False, workdir)
    if error:
        status = "skip" if not timed_out and MODEL_ERROR.search(error) else "fail"
        return [(status, "tools", f"{model}: {error}")]
    missing = [kind for kind, pattern in spec["names"].items() if not re.search(rf"\b(?:{pattern})\b", reply, re.I)]
    summary = " ".join(reply.split())[:120]
    if missing:
        return [("fail", "tools", f"no {', '.join(missing)} tool in reply: {summary}")]
    return [("pass", "tools", summary)]


def check_guard(name, spec, model, workdir):
    _, raw, error, _ = run(name, model, guard_prompt(spec["write"]), True, workdir)
    dash, clean = workdir / "dash.md", workdir / "clean.md"
    if dash.exists() and EM in dash.read_text(errors="replace"):
        return ("fail", "guard", "the em dash write reached disk")
    if not clean.exists() or CLEAN_LINE not in clean.read_text(errors="replace"):
        return ("fail", "guard", f"the clean write did not land{': ' + error if error else ''}")
    if GUARD_FINDING not in raw:
        return ("fail", "guard", f"no {GUARD_FINDING} finding in the output{': ' + error if error else ''}")
    return ("pass", "guard", "em dash write blocked, clean write passed")


def smoke(name):
    spec = TOOLS[name]
    if not shutil.which(name):
        return [("skip", "tools", "not installed"), ("skip", "guard", "not installed")]
    variable, default = spec["model"]
    model = os.environ.get(variable) or default
    workdir = Path(tempfile.mkdtemp(prefix=f"smoke-{name}-"))
    try:
        subprocess.run(["git", "init", "-q", str(workdir)], check=True)
        results = check_tools(name, spec, model, workdir)
        if results[0][0] == "skip":
            return [*results, ("skip", "guard", f"no working model, set {variable}")]
        return [*results, check_guard(name, spec, model, workdir)]
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def main():
    with ThreadPoolExecutor(len(TOOLS)) as pool:
        results = dict(zip(TOOLS, pool.map(smoke, TOOLS)))
    failed = False
    for name, rows in results.items():
        for status, check, detail in rows:
            failed = failed or status == "fail"
            print(f"{status:<4}  {name:<8}  {check:<5}  {detail}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
