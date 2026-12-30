#!/usr/bin/env python3
"""Check the agent files of a repository and compute a score for each aspect.

Usage:
  check.py [ROOT] [--tools claude-code,codex,pi] [--judged id=pass,id=fail,...] [--json]
  check.py --user [--judged ...] [--json]

The script reads files only. It runs no command that a file quotes, and it prints
the place of a secret, never its value. --user checks the user-level setup in the
home folder in place of a repository, and skips files that can hold credentials.

A check has a weight and covers each place where it applies. A check with no place
does not count, such as a hook check in a repository with no hook. A score is 10 times
the weighted share of the places that pass. A failed `hard` check limits the score
of its aspect to 4. The script answers the checks that need no judgment. The agent
answers the checks in JUDGED with --judged, and no score prints before all answers.
Exit 0 with no failed check, 1 with failed checks, 2 on a usage error.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from count_tokens import DESCRIPTION_CHARS, MARKDOWN_SUFFIXES, frontmatter, infer_role, measure, read_measured

ASPECTS = ("Instruction quality", "Discoverability", "Context efficiency", "Maintainability")
QUALITY, DISCOVERY, EFFICIENCY, MAINTENANCE = ASPECTS
HARD_LIMIT = 4.0
CHECKS: dict[str, tuple[str, int, bool]] = {
    "script-exists": (QUALITY, 3, False),
    "package-manager": (QUALITY, 2, False),
    "entrypoint-loads": (DISCOVERY, 5, True),
    "path-exists": (DISCOVERY, 3, False),
    "rule-routed": (DISCOVERY, 3, False),
    "skill-reachable": (DISCOVERY, 3, False),
    "skill-name": (DISCOVERY, 1, False),
    "description-length": (DISCOVERY, 1, False),
    "within-cap": (EFFICIENCY, 3, False),
    "within-target": (EFFICIENCY, 1, False),
    "hook-runnable": (MAINTENANCE, 3, False),
    "open-permission": (MAINTENANCE, 5, True),
    "secret-permission": (MAINTENANCE, 5, True),
    "secret-in-file": (MAINTENANCE, 5, True),
    "personal-untracked": (MAINTENANCE, 1, False),
    "source-pinned-or-checked": (MAINTENANCE, 2, False),
}
JUDGED: dict[str, tuple[str, int, bool, str]] = {
    "contradictions": (QUALITY, 3, True, "No two instruction files contradict each other."),
    "facts": (
        QUALITY,
        3,
        False,
        "Each port, version, limit, unit, and path in the instructions agrees with the code and the configuration.",
    ),
    "specific": (QUALITY, 1, False, "No line is generic advice or repeats what a tool enforces."),
    "triggers": (DISCOVERY, 2, False, "Each skill, agent, and command description says when to use it."),
    "duplicates": (EFFICIENCY, 2, False, "No always-loaded fact occurs two times."),
    "scoped": (EFFICIENCY, 2, False, "No always-loaded line applies only to one path or one kind of work."),
    "current": (MAINTENANCE, 2, False, "No finished plan, stale file, or reference to a removed thing remains."),
    "hooks-work": (MAINTENANCE, 3, False, "Each hook gives the correct result on a sample payload of its tool."),
    "one-source": (MAINTENANCE, 2, False, "Each fact has one owner, and the other files point to it."),
}
TRACES = {
    "claude-code": ("CLAUDE.md", "CLAUDE.local.md", ".claude", ".mcp.json"),
    "codex": ("AGENTS.override.md", ".codex"),
    "pi": (".pi",),
}
MCP_FILES = {"claude-code": ".mcp.json", "codex": ".codex/config.toml", "pi": ".pi/mcp.json"}
ENTRYPOINTS = {
    "AGENTS.md",
    "AGENTS.override.md",
    "CLAUDE.md",
    "CLAUDE.local.md",
    "GEMINI.md",
    "APPEND_SYSTEM.md",
    "SYSTEM.md",
}
TREES = (".agents", ".claude", ".codex", ".pi", ".cursor")
DOC_KINDS = {"rules", "agents", "commands", "prompts", "output-styles"}
CONFIGS = {"settings.json", "settings.local.json", ".mcp.json", "mcp.json", "hooks.json", "config.toml"}
CREDENTIAL_CONFIGS = {"config.toml", "mcp.json", ".mcp.json", "settings.local.json"}
USER_TREES = (".agents", ".claude", ".codex", ".pi/agent")
USER_KINDS = {"rules", "agents", "commands", "prompts", "output-styles", "references", "skills"}
SKIP_DIRS = {"node_modules", ".git", "evals", "fixtures", "__pycache__", "worktrees", "projects", "plugins", "synced"}
LOCKFILES = {
    "pnpm-lock.yaml": "pnpm",
    "yarn.lock": "yarn",
    "package-lock.json": "npm",
    "bun.lock": "bun",
    "bun.lockb": "bun",
}
BUILTINS = set(
    "add audit bin ci config create dedupe deploy dlx doctor exec explain fetch help i import info init install link list login logout ls "
    "outdated pack patch pkg prune publish rebuild remove root self-update setup store unlink up update upgrade version view whoami why workspace x".split()
)
SPAN = re.compile(r"`([^`\n]+)`")
LINK = re.compile(r"\]\(([^)\s#]+)(?:#[^)]*)?\)")
PATH = re.compile(r"^(?:\.{1,2}/)?(?:[\w.@-]+/)*[\w.-]+\.(?:md|mdc|sh|py|js|mjs|cjs|ts|tsx|json|toml|yml|yaml)$")
EXAMPLE = re.compile(
    r"\b(?:example|such as|e\.g\.|never|not|delete|remove|missing|rename|instead of|create)\b", re.IGNORECASE
)
RUN = re.compile(r"(?<![\w/.-])(npm|pnpm|yarn|bun)\s+(?:(?:-[\w-]+(?:=[\w@./*-]+| [\w@./*][\w@./*-]*)?)\s+)*?(run\s+)?([a-z][\w:.-]*)")
PROMPT = re.compile(r"^(\s*)(?:-\s+)?(?:prompt|custom_instructions|claude_args)\s*:\s*(.*)$")
SECRET_PATH = re.compile(
    r"\.env(?!\.(?:example|sample|template))|\.pem\b|\.p12\b|id_(?:rsa|ed25519)|credentials|secrets?/|\.netrc|\.ssh/",
    re.IGNORECASE,
)
SECRET_VALUE = re.compile(
    r"\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|xox[abprs]-[\w-]{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35})|-----BEGIN [A-Z ]*PRIVATE KEY-----"
)
COMMIT = re.compile(r"[0-9a-f]{40}")
SKILL_UPDATER = re.compile(
    r"^(?!\s*#).*(?:\buses:\s*\S*\bupdate-skills\S*@|\b(?:npx|pnpx|bunx|dlx)\s+(?:-\S+\s+)*skills(?:@\S+)?\s+(?:check|update)\b)",
    re.MULTILINE,
)
INTERPRETER = re.compile(r"^(?:/usr/bin/env\s+)?(?:\S*/)?(?:sh|bash|zsh|python3?|node|bun|deno|ruby)(?:\s+-\w+)*\s+")


class Surface:
    def __init__(self, root: Path, user: bool, tools: list[str]):
        self.root = root
        self.user = user
        self.skipped: list[str] = []
        self.files = self.user_files() if user else self.repository_files()
        self.known = set(self.files)
        self.folders = {str(parent) for file in self.files for parent in Path(file).parents}
        self.external = self.external_skills()
        self.agent_files = [file for file in self.files if self.is_agent_file(file)]
        self.tools = tools or self.traced_tools()
        self.results: dict[str, list[tuple[str, bool]]] = defaultdict(list)
        self.notes: list[str] = []
        self.hooks = False

    def repository_files(self) -> list[str]:
        listed = subprocess.run(
            ["git", "-C", str(self.root), "ls-files", "-co", "--exclude-standard", "-z"], capture_output=True, text=True
        )
        if listed.returncode == 0:
            names = [name for name in listed.stdout.split("\0") if name]
        else:
            names = self.walk(self.root)
        return sorted(
            name
            for name in set(names)
            if not SKIP_DIRS.intersection(Path(name).parts[:-1]) and (self.root / name).is_file()
        )

    def user_files(self) -> list[str]:
        names: list[str] = []
        seen: set[Path] = set()
        for tree in USER_TREES:
            base = self.root / tree
            if not base.is_dir():
                continue
            for entry in sorted(base.iterdir()):
                real = entry.resolve()
                if real in seen:
                    continue
                if entry.is_file() and (entry.name in ENTRYPOINTS or entry.name in CONFIGS):
                    if entry.name in CREDENTIAL_CONFIGS:
                        self.skipped.append(f"{tree}/{entry.name}")
                    else:
                        names.append(f"{tree}/{entry.name}")
                elif entry.is_dir() and entry.name in USER_KINDS | {"hooks"}:
                    seen.add(real)
                    names.extend(f"{tree}/{entry.name}/{name}" for name in self.walk(entry))
        return sorted(name for name in names if not SKIP_DIRS.intersection(Path(name).parts))

    @staticmethod
    def walk(base: Path) -> list[str]:
        found: list[str] = []
        for folder, folders, names in os.walk(base):
            folders[:] = [name for name in folders if name not in SKIP_DIRS and not name.startswith(".")]
            found.extend(os.path.relpath(os.path.join(folder, name), base) for name in names)
        return found

    def external_skills(self) -> dict[str, tuple[str, dict[str, object]]]:
        entries: dict[str, tuple[str, dict[str, object]]] = {}
        for lock in ("skills-lock.json", ".agents/skills-lock.json", ".agents/.skill-lock.json"):
            try:
                skills = json.loads((self.root / lock).read_text(encoding="utf-8")).get("skills", {})
                entries.update(
                    {name: (lock, entry if isinstance(entry, dict) else {}) for name, entry in skills.items()}
                )
            except (OSError, ValueError, AttributeError):
                continue
        return entries

    def skill_of(self, file: str) -> str | None:
        parts = Path(file).parts
        return parts[parts.index("skills") + 1] if "skills" in parts[:-2] else None

    def is_agent_file(self, file: str) -> bool:
        path = Path(file)
        if self.skill_of(file) in self.external:
            return False
        if path.name in ENTRYPOINTS or file in {".github/copilot-instructions.md", ".mcp.json"}:
            return True
        if not any(tree in path.parts for tree in TREES):
            return False
        return path.name in CONFIGS or (
            path.suffix in {".md", ".mdc"}
            and (path.name == "SKILL.md" or bool(DOC_KINDS.intersection(path.parts[:-1])))
        )

    def traced_tools(self) -> list[str]:
        if self.user:
            return [
                tool
                for tool, folder in (("claude-code", ".claude"), ("codex", ".codex"), ("pi", ".pi/agent"))
                if (self.root / folder).is_dir()
            ]
        return [
            tool
            for tool, traces in TRACES.items()
            if any(trace in self.known or trace in self.folders for trace in traces)
        ]

    def text(self, file: str) -> str:
        return read_measured(self.root / file)

    def add(self, check: str, place: str, passed: bool) -> None:
        self.results[check].append((place, passed))

    def exists(self, reference: str, file: str) -> bool:
        reference = reference[2:] if reference.startswith("./") else reference
        folder = self.root / Path(file).parent
        bases = [folder, *(parent for parent in folder.parents if parent == self.root or self.root in parent.parents)]
        if any((base / reference).exists() for base in bases):
            return True
        tail = "/" + reference.lstrip("./")
        return any(("/" + name).endswith(tail) for name in self.files)


def spans(text: str) -> list[tuple[int, str, str]]:
    found: list[tuple[int, str, str]] = []
    fenced = False
    for number, line in enumerate(text.splitlines(), 1):
        if line.lstrip().startswith(("```", "~~~")):
            fenced = not fenced
        elif fenced:
            found.append((number, line.strip(), line))
        else:
            found.extend((number, span, line) for span in SPAN.findall(line))
    return found


def workflow_prompts(text: str) -> list[tuple[int, str]]:
    found: list[tuple[int, str]] = []
    indent = None
    for number, line in enumerate(text.splitlines(), 1):
        if indent is not None and line.strip():
            if len(line) - len(line.lstrip()) > indent:
                found.append((number, line))
                continue
            indent = None
        match = PROMPT.match(line)
        if match:
            found.append((number, match.group(2)))
            if match.group(2).strip()[:1] in {"|", ">"}:
                indent = len(match.group(1))
    return found


def strings(value: object) -> list[str]:
    if isinstance(value, dict):
        return [item for part in value.values() for item in strings(part)]
    if isinstance(value, list):
        return [item for part in value for item in strings(part)]
    return [value] if isinstance(value, str) else []


def load_json(surface: Surface, file: str) -> dict:
    try:
        data = json.loads(surface.text(file))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def check_paths(surface: Surface) -> None:
    for file in surface.agent_files:
        seen: set[str] = set()
        text = surface.text(file)
        if Path(file).suffix in {".md", ".mdc"}:
            candidates = [(number, word, line) for number, span, line in spans(text) for word in span.split()]
            candidates += [
                (number, target, "")
                for number, line in enumerate(text.splitlines(), 1)
                for target in LINK.findall(line)
            ]
        elif Path(file).name in {".mcp.json", "mcp.json"}:
            candidates = [(1, word, "") for value in strings(load_json(surface, file)) for word in value.split()]
        else:
            continue
        for number, word, line in candidates:
            word = word.lstrip("\"'(").rstrip("\"'.,;:)")
            if word in seen or "/" not in word or not PATH.match(word) or word.startswith("@") or EXAMPLE.search(line):
                continue
            if Path(file).name == "SKILL.md" and not word.startswith(("scripts/", "references/", "assets/", "./")):
                continue
            seen.add(word)
            found = surface.exists(word, file)
            if not found and not surface.user:
                ignored = subprocess.run(
                    ["git", "-C", str(surface.root), "check-ignore", "-q", "--", word], capture_output=True
                )
                if ignored.returncode == 0:
                    continue
            surface.add("path-exists", f"{file}:{number} -> {word}", found)
    for file in surface.files:
        if not file.startswith(".github/workflows/"):
            continue
        for number, line in workflow_prompts(surface.text(file)):
            for word in re.split(r"[\s`\"']+", line):
                word = word.lstrip("(").rstrip(".,;:)")
                if "/" in word and PATH.match(word):
                    surface.add("path-exists", f"{file}:{number} -> {word}", surface.exists(word, file))


def check_commands(surface: Surface) -> None:
    manifests = {file: load_json(surface, file) for file in surface.files if Path(file).name == "package.json"}
    if not manifests or surface.user:
        return
    scripts = {name for data in manifests.values() for name in (data.get("scripts") or {})}
    packages = {
        name
        for data in manifests.values()
        for kind in ("dependencies", "devDependencies", "optionalDependencies")
        for name in (data.get(kind) or {})
    }
    declared = str((manifests.get("package.json") or {}).get("packageManager") or "").split("@")[0]
    manager = declared or next((name for lock, name in LOCKFILES.items() if lock in surface.known), "")
    for file in surface.agent_files:
        if Path(file).suffix not in {".md", ".mdc"}:
            continue
        for number, span, line in spans(surface.text(file)):
            for tool, run, name in RUN.findall(span):
                if EXAMPLE.search(line) or not run and (name in BUILTINS or name == "run") and name not in scripts:
                    continue
                place = f"{file}:{number} -> {' '.join(filter(None, (tool, run.strip(), name)))}"
                known = name in scripts or (
                    tool != "npm"
                    and not run
                    and (
                        name == "tsc"
                        or any(name in package for package in packages)
                        or (surface.root / "node_modules/.bin" / name).exists()
                    )
                )
                surface.add("script-exists", place, known)
                if manager:
                    surface.add("package-manager", place, tool == manager)


def check_entrypoints(surface: Surface) -> None:
    if surface.user:
        return
    for file in surface.files:
        path = Path(file)
        if path.name != "AGENTS.md" or any(part in path.parts for part in (".agents", ".claude", "skills")):
            continue
        folder = path.parent
        if "claude-code" in surface.tools:
            above = [folder, *folder.parents]
            blockers = [
                str(base / name)
                for base in above
                for name in ("CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md")
                if str(base / name) in surface.known
            ]
            if surface.root == Path.home():
                blockers = [name for name in blockers if name != ".claude/CLAUDE.md"]
            same = [name for name in blockers if Path(name).parent in {folder, folder / ".claude"}]
            imported = any(
                "AGENTS.md" in re.findall(r"@(?:\.{0,2}/)*(AGENTS\.md)", surface.text(name))
                or (surface.root / name).resolve() == (surface.root / file).resolve()
                for name in same
            )
            reason = "" if not blockers or imported else f", hidden by {blockers[0]}"
            surface.add("entrypoint-loads", f"{file} in Claude Code{reason}", not reason)
        override = str(folder / "AGENTS.override.md")
        for tool, label in (("codex", "Codex"), ("pi", "Pi")):
            if tool in surface.tools:
                hidden = override in surface.known
                surface.add(
                    "entrypoint-loads", f"{file} in {label}{f', replaced by {override}' if hidden else ''}", not hidden
                )


def check_routes(surface: Surface) -> None:
    routes = "\n".join(surface.text(file) for file in surface.agent_files if Path(file).suffix in {".md", ".mdc"})
    for file in surface.files:
        parts = Path(file).parts
        if ".agents" in parts and "rules" in parts and file.endswith(".md"):
            tail = "/".join(parts[parts.index("rules") :])
            surface.add("rule-routed", file, tail in routes)


def check_skills(surface: Surface) -> None:
    for file in surface.files:
        path = Path(file)
        name = surface.skill_of(file)
        if path.name != "SKILL.md" or name != path.parent.name or name in surface.external:
            continue
        metadata = frontmatter(surface.text(file))
        declared = metadata.get("name", "").strip("\"'")
        surface.add(
            "skill-name",
            f"{file} has the name {declared or 'none'}",
            declared == name and bool(re.fullmatch(r"[a-z0-9-]{1,64}", name)),
        )
        length = len(re.sub(r"\s+", " ", metadata.get("description", "")).strip())
        surface.add(
            "description-length",
            f"{file} has {length} characters",
            DESCRIPTION_CHARS[0] <= length <= DESCRIPTION_CHARS[2],
        )
        if "claude-code" in surface.tools and ".agents" in path.parts:
            base = surface.root.joinpath(*path.parts[: path.parts.index(".agents")])
            surface.add(
                "skill-reachable", f"{file} in Claude Code", (base / ".claude/skills" / name / "SKILL.md").is_file()
            )


def check_sources(surface: Surface) -> None:
    workflows = (surface.root / ".github/workflows").glob("*.y*ml")
    checked = any(SKILL_UPDATER.search(file.read_text(encoding="utf-8", errors="replace")) for file in workflows)
    for name, (lock, entry) in sorted(surface.external.items()):
        if entry.get("sourceType") in {"local", "node_modules", "download", "well-known"}:
            continue
        pinned = bool(COMMIT.fullmatch(str(entry.get("ref") or "")))
        surface.add(
            "source-pinned-or-checked",
            f"{lock}: {name} has no commit in `ref`, and no workflow checks its source",
            pinned or checked,
        )


def check_budgets(surface: Surface) -> None:
    seen: set[Path] = set()
    for file in surface.files:
        path = surface.root / file
        if path.resolve() in seen:
            continue
        seen.add(path.resolve())
        if path.suffix not in MARKDOWN_SUFFIXES or surface.skill_of(file) in surface.external:
            continue
        if not (path.name in ENTRYPOINTS or any(tree in path.parts for tree in TREES)) or not infer_role(
            path, frontmatter(surface.text(file))
        ):
            continue
        row = measure(path, None)
        surface.add("within-cap", f"{file} {', '.join(row['cap'])}".strip(), not row["cap"])
        if not row["cap"]:
            surface.add("within-target", f"{file} {', '.join(row['target'])}".strip(), not row["target"])


def check_configs(surface: Surface) -> None:
    for file in surface.agent_files:
        path = Path(file)
        if path.name not in CONFIGS:
            continue
        surface.add("secret-in-file", file, not SECRET_VALUE.search(surface.text(file)))
        data = load_json(surface, file)
        permissions = data.get("permissions") if isinstance(data.get("permissions"), dict) else {}
        allowed = [entry for entry in permissions.get("allow") or [] if isinstance(entry, str)]
        if path.suffix == ".json" and "permissions" in data:
            wide = [entry for entry in allowed if entry in {"Bash", "Bash(*)", "Bash(:*)", "*"}]
            if permissions.get("defaultMode") == "bypassPermissions":
                wide.append("bypassPermissions")
            surface.add("open-permission", f"{file} {', '.join(wide)}".strip(), not wide)
            secret = [entry for entry in allowed if SECRET_PATH.search(entry)]
            surface.add("secret-permission", f"{file} {', '.join(secret)}".strip(), not secret)
        if path.name == "config.toml":
            text = surface.text(file)
            wide = re.search(r'^\s*approval_policy\s*=\s*"never"', text, re.MULTILINE) and re.search(
                r'^\s*sandbox_mode\s*=\s*"danger-full-access"', text, re.MULTILINE
            )
            surface.add("open-permission", f"{file}{' approval never with full access' if wide else ''}", not wide)
        check_hooks(surface, file, data.get("hooks"))


def check_hooks(surface: Surface, file: str, hooks: object) -> None:
    commands = [
        hook.get("command")
        for groups in (hooks.values() if isinstance(hooks, dict) else [])
        if isinstance(groups, list)
        for group in groups
        if isinstance(group, dict)
        for hook in group.get("hooks") or []
        if isinstance(hook, dict)
    ]
    surface.hooks = surface.hooks or bool(commands)
    for command in sorted({command for command in commands if isinstance(command, str)}):
        plain = command.replace('"', "").replace("'", "")
        for variable in ("${CLAUDE_PROJECT_DIR}", "$CLAUDE_PROJECT_DIR"):
            plain = plain.replace(variable, str(surface.root))
        for variable in ("${HOME}", "$HOME"):
            plain = plain.replace(variable, str(Path.home()))
        interpreted = INTERPRETER.match(plain)
        target = (plain[interpreted.end() :] if interpreted else plain).split()
        if not target or "/" not in target[0] or re.search(r"[|;&$<>]", target[0]):
            continue
        script = Path(target[0]) if target[0].startswith("/") else surface.root / target[0]
        if target[0].startswith("/bin/") or target[0].startswith("/usr/"):
            continue
        state = "" if script.is_file() else " is missing"
        if not state and not interpreted and not os.access(script, os.X_OK):
            state = " is not executable"
        name = os.path.relpath(script, surface.root)
        surface.add("hook-runnable", f"{file} -> {name}{state}", not state)


def check_personal(surface: Surface) -> None:
    if surface.user:
        return
    listed = subprocess.run(["git", "-C", str(surface.root), "ls-files", "-z"], capture_output=True, text=True)
    for file in listed.stdout.split("\0") if listed.returncode == 0 else []:
        if file and Path(file).name in {"CLAUDE.local.md", "settings.local.json"}:
            surface.add("personal-untracked", f"{file} is tracked", False)


def mcp_notes(surface: Surface) -> None:
    if surface.user:
        return
    servers: dict[str, set[str]] = {}
    for tool in surface.tools:
        file = MCP_FILES[tool]
        if file not in surface.known:
            servers[tool] = set()
        elif file.endswith(".toml"):
            servers[tool] = set(re.findall(r'^\s*\[mcp_servers\."?([\w-]+)"?\]', surface.text(file), re.MULTILINE))
        else:
            servers[tool] = set(load_json(surface, file).get("mcpServers") or {})
    for name in sorted(set().union(*servers.values())) if servers else []:
        without = [tool for tool in servers if name not in servers[tool]]
        if without:
            have = [tool for tool in servers if name in servers[tool]]
            surface.notes.append(
                f"MCP server `{name}` is set for {', '.join(have)}, but not for {', '.join(without)} ({', '.join(MCP_FILES[tool] for tool in without)})."
            )


def parse_judged(value: str) -> dict[str, bool]:
    answers: dict[str, bool] = {}
    for part in filter(None, (item.strip() for item in value.split(","))):
        name, _, verdict = part.partition("=")
        if name not in JUDGED or verdict not in {"pass", "fail"}:
            sys.exit(f"check.py: `{part}` is not valid. Use <id>=pass or <id>=fail with one of: {', '.join(JUDGED)}.")
        answers[name] = verdict == "pass"
    return answers


def applicable(surface: Surface) -> list[str]:
    described = any(
        Path(file).name == "SKILL.md" or {"agents", "commands", "prompts"}.intersection(Path(file).parts[:-1])
        for file in surface.agent_files
    )
    subjects = {"hooks-work": surface.hooks, "triggers": described}
    return [check for check in JUDGED if subjects.get(check, True)]


def score(surface: Surface, answers: dict[str, bool]) -> dict[str, dict[str, object]]:
    rows: dict[str, dict[str, object]] = {}
    for aspect in ASPECTS:
        total = earned = 0.0
        passed = count = 0
        limited: list[str] = []
        for check, (owner, weight, hard) in CHECKS.items():
            places = surface.results.get(check)
            if owner != aspect or not places:
                continue
            good = sum(ok for _, ok in places)
            total += weight
            earned += weight * good / len(places)
            passed += good == len(places)
            count += 1
            if hard and good < len(places):
                limited.append(check)
        for check, (owner, weight, hard, _) in JUDGED.items():
            if owner != aspect or check not in applicable(surface):
                continue
            total += weight
            earned += weight * answers[check]
            passed += answers[check]
            count += 1
            if hard and not answers[check]:
                limited.append(check)
        if not total:
            rows[aspect] = {"score": None, "passed": 0, "checks": 0, "limited_by": []}
            continue
        value = 10 * earned / total
        if limited:
            value = min(value, HARD_LIMIT)
        rows[aspect] = {"score": round(value, 1), "passed": passed, "checks": count, "limited_by": limited}
    return rows


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Check the agent files of a repository and compute a score for each aspect."
    )
    parser.add_argument("root", nargs="?", default=".", help="folder inside the repository")
    parser.add_argument("--user", action="store_true", help="check the user-level setup in the home folder")
    parser.add_argument(
        "--tools",
        default="",
        help=f"tools that the repository supports: {', '.join(TRACES)}; default: those with traces",
    )
    parser.add_argument(
        "--judged", default="", help="answers to the judged checks, as id=pass or id=fail, separated by commas"
    )
    parser.add_argument("--json", action="store_true", help="emit JSON")
    options = parser.parse_args()
    tools = [tool for tool in options.tools.split(",") if tool]
    unknown = [tool for tool in tools if tool not in TRACES]
    if unknown:
        print(f"check.py: no loader facts for {', '.join(unknown)}. Check that tool by hand.", file=sys.stderr)
        tools = [tool for tool in tools if tool in TRACES]
    root = Path.home() if options.user else Path(options.root).resolve()
    if not root.is_dir():
        print(f"check.py: {options.root} is not a folder.", file=sys.stderr)
        return 2
    if not options.user:
        top = subprocess.run(["git", "-C", str(root), "rev-parse", "--show-toplevel"], capture_output=True, text=True)
        root = Path(top.stdout.strip()) if top.returncode == 0 else root
    answers = parse_judged(options.judged)
    surface = Surface(root, options.user, tools)
    for run in (
        check_entrypoints,
        check_paths,
        check_routes,
        check_skills,
        check_sources,
        check_commands,
        check_budgets,
        check_configs,
        check_personal,
        mcp_notes,
    ):
        run(surface)
    failures = [(check, place) for check in CHECKS for place, ok in surface.results.get(check, []) if not ok]
    missing = [check for check in applicable(surface) if check not in answers]
    scores = {} if missing else score(surface, answers)
    if options.json:
        print(
            json.dumps(
                {
                    "root": str(root),
                    "tools": surface.tools,
                    "failures": failures,
                    "notes": surface.notes,
                    "skipped": surface.skipped,
                    "unanswered": missing,
                    "scores": scores,
                },
                indent=2,
            )
        )
        return 1 if failures or not all(answers.values()) else 0
    print(f"Tools: {', '.join(surface.tools) or 'no trace found'}")
    for check in CHECKS:
        places = surface.results.get(check)
        if places:
            print(f"{check}: {sum(ok for _, ok in places)} of {len(places)} pass")
            for place, ok in places:
                if not ok:
                    print(f"  FAIL {place}")
    for note in surface.notes:
        print(f"ASK {note}")
    for file in surface.skipped:
        print(f"SKIPPED {file}: it can hold credentials")
    if missing:
        print("\nNo scores yet. Answer each check from the files, then run again with --judged:")
        for check in missing:
            print(f"  {check}: {JUDGED[check][3]}")
        print(f"  --judged {','.join(f'{check}=pass|fail' for check in missing)}")
    else:
        print()
        for aspect, row in scores.items():
            if row["score"] is None:
                print(f"{aspect}: no score, because no check applies")
                continue
            limit = f", limited to {HARD_LIMIT:g} by {', '.join(row['limited_by'])}" if row["limited_by"] else ""
            print(f"{aspect}: {row['score']} ({row['passed']} of {row['checks']} checks pass in full{limit})")
    return 1 if failures or not all(answers.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
