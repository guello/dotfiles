"""Regression tests for the agent hooks in the parent folder.

Usage: python3 run.py [-v]
Each case runs a hook with a payload in a scratch HOME under $XDG_CACHE_HOME, because the
budget hook skips temporary folders. It checks the verdict and the output of each hook.
The command exits 1 when a case fails. HOOKS_DIR runs the cases against another hooks folder.
One case runs the pre-push Git hook of the repository on a small scratch push and fails above PUSH_LIMIT
seconds. It is skipped when a tool that the hook needs is missing.
The check-workflows and audit-lockfile cases push scratch repositories to local bare remotes with the global Git config hooks.
A stub osv-scanner keeps them offline. They are skipped when zizmor, actionlint, or node is missing.
The agent-memory cases use scratch memory stores and clones of local bare remotes. They are skipped when betterleaks is missing.
"""

import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TESTS = Path(__file__).resolve().parent
HOOKS = Path(os.environ.get("HOOKS_DIR") or TESTS.parent)
REPO = TESTS.parents[2]
PUSH_LIMIT = 3.0
EM, EN = chr(0x2014), chr(0x2013)
USERS, HOMES = "/Users" + "/", "/home" + "/"
SHELL_LINE = "- Use `source` in zsh and Bash; use `.` in POSIX sh, where `source` is not defined."
APPLIES = "Applies to shell scripts and startup files: `.sh`, `.bash`, `.zsh`, `.zshrc`, and `.profile`."
LONG_OLD = (
    "The hook reads the payload from standard input and resolves the path of the edited file "
    "before it runs the formatter that the repository configures for that file type."
)
LONG_NEW = " ".join(["Run the formatter on each file that the agent edits in the repository"] * 2) + "."
GIT = [
    "git",
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@example.com",
    "-c",
    "init.defaultBranch=main",
    "-c",
    "commit.gpgsign=false",
]
BUDGET_STUB = """import sys
text = open(sys.argv[1]).read()
if "CAP" in text:
    print(sys.argv[1] + ": over cap")
    sys.exit(1)
if "TARGET" in text:
    print(sys.argv[1] + ": above target")
"""
CLAUDE_STUB = """#!/bin/sh
printf '%s\\n' "$*" >>"$STUB_LOG"
cat >/dev/null
sleep "${STUB_SLEEP:-0}"
echo fix-login-bug
"""
OXFMT_STUB = """#!/bin/sh
echo local >"$STUB_LOG"
"""
OSV_STUB = """#!/bin/sh
if grep -q lodash pnpm-lock.yaml; then
  echo '{"results":[{"packages":[{"package":{"name":"lodash","version":"4.17.15"},"vulnerabilities":[{"id":"GHSA-test"}]}]}]}'
  exit 1
fi
echo '{"results":[]}'
"""
FAIL_STUB = """#!/bin/sh
touch "$STUB_LOG"
exit 1
"""
WORKFLOW = "name: {name}\non: {on}\npermissions: {{}}\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo {run}\n"
CLEAN_WORKFLOW = WORKFLOW.format(name="clean", on="push", run="ok")
BAD_WORKFLOW = WORKFLOW.format(name="bad", on="issues", run='"${{ github.event.issue.title }}"')
LOCKFILE = """lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      {0}:
        specifier: {1}
        version: {1}

packages:

  {0}@{1}:
    resolution: {{integrity: sha512-AAAA}}

snapshots:

  {0}@{1}: {{}}
"""
WORD_LIST = "\n".join(f"setting-{n} value with no end; keep {n}" for n in range(200)) + "\n"
SKILL = (
    "---\nname: demo\ndescription: "
    + " ".join(["Reads the files that the user names and writes a short report"] * 4)
    + "\n---\n\n# Demo\n\nRead each file.\n"
)


def write(path, text, mode=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    if mode:
        path.chmod(mode)
    return path


def repo(path, files, ignore=""):
    for name, text in files.items():
        write(path / name, text)
    if ignore:
        write(path / ".gitignore", ignore)
    subprocess.run(GIT + ["init", "-q", str(path)], check=True)
    subprocess.run(GIT + ["-C", str(path), "add", "-A"], check=True)
    subprocess.run(GIT + ["-C", str(path), "commit", "-qm", "init"], check=True)
    return path


class Sandbox:
    def __init__(self, root):
        self.root = root
        self.home = repo(
            root / "home",
            {
                ".agents/rules/shell.md": "# Shell\n\n" + SHELL_LINE + "\n",
                ".agents/rules/cap.md": "# Cap\n\nCAP\n",
                ".agents/rules/target.md": "# Target\n\nTARGET\n",
                ".agents/rules/clean.md": "# Clean\n\nShort.\n",
                ".agents/rules/ignored.md": "# Ignored\n\nCAP\n",
                ".agents/plans/plan.md": "# Plan\n\nCAP\n",
                ".agents/skills/agent-config/scripts/count_tokens.py": BUDGET_STUB,
                "docs/notes.md": "# Notes\n\nCAP\n",
                ".claude/mods/CLAUDE.md": "# Mods\n\nTARGET\n",
            },
            ignore="ignored.md\n",
        )
        subprocess.run(
            GIT + ["-C", str(self.home), "worktree", "add", "-q", str(self.home / ".wt"), "-b", "wt"], check=True
        )
        self.worktree = self.home / ".wt"
        self.project = repo(
            root / "project",
            {
                "docs/shell.md": "# Shell\n\n" + APPLIES + "\n\n" + SHELL_LINE + "\n",
                "docs/long.md": "# Long\n\n" + LONG_OLD + "\n",
                "docs/blog.md": "# Post\n\nOld text.\n",
                "docs/notes.txt": "Old text.\n",
                "src/utils.ts": "export const x = 1\n",
                "src/noted.ts": "// old\nexport const y = 1\n",
                "package.json": '{"name": "app", "private": true}\n',
                "lib/package.json": '{"name": "@acme/lib"}\n',
                "lib/src/index.ts": "export const z = 1\n",
                "msg-dash.txt": "fix: resolve path " + EM + " once\n",
                "ignored/notes.md": "# Notes\n\nOld text.\n",
                ".oxfmtrc.json": "{}\n",
            },
            ignore="ignored/\nnode_modules/\n",
        )
        write(self.project / "node_modules/.bin/oxfmt", OXFMT_STUB.replace("local", "project"), 0o755)
        subprocess.run(GIT + ["-C", str(self.project), "config", "agents.ste", "true"], check=True)
        prose = {"docs/shell.md": "# Shell\n\n" + SHELL_LINE + "\n"}
        self.off = repo(root / "off", prose)
        self.bogus = repo(root / "bogus", prose)
        subprocess.run(GIT + ["-C", str(self.bogus), "config", "agents.ste", "maybe"], check=True)
        self.inherited = repo(root / "ste/inherited", prose)
        self.override = repo(root / "ste/override", prose)
        subprocess.run(GIT + ["-C", str(self.override), "config", "agents.ste", "false"], check=True)
        write(root / "ste.gitconfig", "[agents]\n  ste = true\n")
        write(self.home / ".gitconfig", f'[includeIf "gitdir:{root}/ste/"]\n  path = {root}/ste.gitconfig\n')
        self.plain = repo(root / "plain", {"src/a.ts": "export const a = 1\n"})
        self.outside = write(root / "outside/notes.md", "# Notes\n\nOld text.\n")
        self.bin = root / "bin"
        write(self.bin / "claude", CLAUDE_STUB, 0o755)
        self.env = {
            **os.environ,
            "HOME": str(self.home),
            "XDG_STATE_HOME": str(root / "state"),
            "TMPDIR": str(root / "tmp") + "/",
            "PATH": str(self.bin) + ":" + os.environ.get("PATH", ""),
        }
        self.env.pop("XDG_CONFIG_HOME", None)
        self.env.pop("PYENV_VERSION", None)
        self.env.pop("PYENV_ROOT", None)
        (root / "tmp").mkdir()
        self.procs = []
        (self.home / ".claude/skills").symlink_to("../.agents/skills")
        (self.home / ".claude/jobs").mkdir()
        (self.home / ".claude/worktrees").mkdir()
        (self.home / ".claude/worktrees/rules").symlink_to("../../.agents/rules")
        (self.home / "docs/ignored.md").symlink_to("../.agents/rules")


def edit(fp, old, new, cwd):
    return {
        "tool_name": "Edit",
        "cwd": str(cwd),
        "tool_input": {"file_path": str(fp), "old_string": old, "new_string": new},
    }


def write_payload(fp, content, cwd):
    return {"tool_name": "Write", "cwd": str(cwd), "tool_input": {"file_path": str(fp), "content": content}}


def bash(cmd, cwd):
    return {"tool_name": "Bash", "cwd": str(cwd), "tool_input": {"command": cmd}}


def writing_cases(s):
    p, md, h, off = s.project, s.project / "docs/shell.md", s.home, s.off
    line = SHELL_LINE

    def add(text, fp=md):
        return edit(fp, line, line + text, p)

    def add_in(where, text):
        return edit(where / "docs/shell.md", line, line + text, where)

    six = {"stderr": "ste(6.3)"}

    hook = "check-writing.sh"
    cases = [
        ("B", "md adds a /home path", add(" See " + HOMES + "alice/x.")),
        ("P", "md adds /Users/Shared", add(" See " + USERS + "Shared/x.")),
        ("P", "md adds the Linuxbrew prefix", add(" See `" + HOMES + "linuxbrew/.linuxbrew`.")),
        ("P", "md adds a URL with a home segment", add(" See <https://example.com" + HOMES + "page>.")),
        ("B", "md adds a sentence over 25 words", add("\n\n" + LONG_NEW)),
        ("B", "md adds a contraction", add(" Don't use it.")),
        ("P", "md semicolon in a code span", add(" Run `a; b` here.")),
        ("P", "md semicolon in a fence", add("\n\n```sh\na; b\n```")),
        (
            "B",
            "ts adds em dash",
            edit(p / "src/utils.ts", "export", "const dash = '" + EM + "'\nexport", p),
            {"stderr": "no-dash"},
        ),
        ("P", "ts adds plain code", edit(p / "src/utils.ts", "export", "const url = 'https://example.com'\nexport", p)),
        ("B", "ts adds a comment", edit(p / "src/utils.ts", "export", "// a - b\nexport", p), {"stderr": "no-comment"}),
        (
            "B",
            "ts adds JSDoc in a private package",
            edit(p / "src/utils.ts", "export", "/** Adds. */\nexport", p),
            {"stderr": "no-comment"},
        ),
        (
            "P",
            "ts adds JSDoc on an export of a published package",
            edit(p / "lib/src/index.ts", "export", "/** Adds. */\nexport", p),
        ),
        (
            "P",
            "ts adds a lint directive",
            edit(p / "src/utils.ts", "export", "// eslint-disable-next-line no-console\nexport", p),
        ),
        ("P", "ts edit beside an old comment", edit(p / "src/noted.ts", "= 1", "= 2", p)),
        (
            "B",
            "lua adds a sentence",
            write_payload(p / "src/a.lua", "-- it explains the next line\nlocal a = 1\n", p),
            {"stderr": "no-comment"},
        ),
        (
            "B",
            "sh adds a comment in the body",
            write_payload(p / "bin/job.sh", '#!/bin/sh\n#\n# Runs the job.\n\nset -u\n# go\necho "a # b"\n', p),
            {"stderr": "bin/job.sh:6"},
        ),
        (
            "P",
            "sh adds a header and a heredoc with a heading",
            write_payload(p / "bin/doc.sh", "#!/bin/sh\n#\n# Writes the doc.\n\ncat <<EOF\n# Title\nEOF\n", p),
        ),
        ("P", "config file adds a section label", write_payload(p / "ci.yml", "# build\nname: ci\n", p)),
        ("P", "md removes a semicolon line", edit(md, line, "- Use `source` in zsh and Bash.", p)),
        ("P", "md one-word change in an old long sentence", edit(p / "docs/long.md", "resolves", "finds", p)),
        (
            "B",
            "md edit makes an old long sentence longer",
            edit(p / "docs/long.md", "resolves", "reads and resolves", p),
        ),
        ("P", "md contraction in double quotes", add(' Do not write "don\'t" here.')),
        ("B", "Write a new md with a contraction", write_payload(p / "docs/fresh.md", "# T\n\nIt's new.\n", p)),
        (
            "B",
            "MultiEdit adds em dash",
            {
                "tool_name": "MultiEdit",
                "cwd": str(p),
                "tool_input": {
                    "file_path": str(md),
                    "edits": [{"old_string": line, "new_string": line + " a " + EM + " b."}],
                },
            },
        ),
        ("P", "md in a gitignored folder", edit(p / "ignored/notes.md", "Old text.", "It's new.", p)),
        ("P", "file in the .git folder", edit(p / ".git/description", "Unnamed", "Unnamed " + EM, p)),
        ("P", "md outside a repository", edit(s.outside, "Old text.", "It's new " + EM + " ok.", s.root)),
        ("P", "txt contraction", edit(p / "docs/notes.txt", "Old text.", "It's new.", p)),
        ("P", "md adds a session link (commit text only)", add(" See https://claude.ai/code/session_abc.")),
        (
            "P",
            "home repo adds ~/.agents",
            edit(h / ".agents/rules/shell.md", line, line + " See `~/.agents/rules/shell.md`.", h),
        ),
        (
            "P",
            "home worktree adds ~/.agents",
            edit(s.worktree / ".agents/rules/shell.md", line, line + " See `~/.agents/rules/shell.md`.", s.worktree),
        ),
        (
            "B",
            "commit heredoc with an AI trailer",
            bash(
                "git commit -m \"$(cat <<'EOF'\nfix: resolve path once\n\nCo-Authored-By: Claude Opus <noreply@anthropic.com>\nEOF\n)\"",
                p,
            ),
        ),
        (
            "B",
            "commit -F - heredoc with Generated with",
            bash(
                "git commit -F - <<'EOF'\nfix: resolve path once\n\nGenerated with [Claude Code](https://claude.com)\nEOF",
                p,
            ),
        ),
        ("B", "commit -F file with em dash", bash("git commit -F msg-dash.txt", p)),
        ("B", "commit -am with a semicolon", bash('git commit -am "fix: resolve path; cache it"', p)),
        ("B", "commit --message= with a contraction", bash('git commit --message="fix: don\'t resolve twice"', p)),
        ("B", "git -C commit with em dash", bash('git -C . commit -m "fix: a ' + EM + ' b"', p)),
        ("B", "gh pr create body with em dash", bash('gh pr create --title "fix: x" --body "a ' + EM + ' b"', p)),
        ("B", "gh issue comment with a contraction", bash('gh issue comment 1 --body "It\'s fixed."', p)),
        (
            "B",
            "gh api with a claude.ai link",
            bash("gh api repos/o/r/issues -f body='see https://claude.ai/code/session_abc'", p),
        ),
        ("B", "tag -m with em dash", bash('git tag -a v1 -m "v1 ' + EM + ' first"', p)),
        ("B", "commit with an env prefix", bash('GIT_AUTHOR_DATE=now git commit -m "a ' + EM + ' b"', p)),
        ("B", "commit behind env", bash('env A=1 git commit -m "a ' + EM + ' b"', p)),
        ("B", "commit inside sh -c", bash("sh -c 'git commit -m \"a " + EM + " b\"'", p)),
        ("B", "commit behind rex run", bash('rex run -c "$PWD" --wait -- git commit -m "a ' + EM + ' b"', p)),
        ("P", "plain commit", bash('git commit -m "fix: resolve the path once"', p)),
        (
            "B",
            "commit --trailer with an AI co-author",
            bash('git commit -m "fix: x" --trailer "Co-authored-by: Claude <c@a.com>"', p),
        ),
        (
            "B",
            "commit with a session link",
            bash('git commit -m "fix: x" -m "See https://claude.ai/code/session_abc"', p),
        ),
        ("B", "commit with a Claude-Session trailer", bash('git commit -m "fix: x" -m "Claude-Session: abc"', p)),
        ("B", "commit body over 25 words", bash('git commit -m "fix: x" -m "' + LONG_NEW + '"', p)),
        ("P", "git status", bash("git status", p)),
        ("P", "patch-like command text", bash("echo 'git commit -m a" + EM + "b' > /dev/null", p)),
        ("P", "md long sentence, agents.ste unset", add_in(off, "\n\n" + LONG_NEW)),
        ("B", "md long sentence, agents.ste true from includeIf", add_in(s.inherited, "\n\n" + LONG_NEW), six),
        ("P", "md long sentence, local false overrides includeIf", add_in(s.override, "\n\n" + LONG_NEW)),
        ("P", "md long sentence, invalid agents.ste", add_in(s.bogus, "\n\n" + LONG_NEW)),
        ("P", "md contraction, agents.ste unset", add_in(off, " Don't use it.")),
        ("B", "md em dash, agents.ste unset", add_in(off, " Keep it short " + EM + " always."), {"stderr": "no-dash"}),
        (
            "B",
            "md /Users path, agents.ste unset",
            add_in(off, " See " + USERS + "alice/x."),
            {"stderr": "no-user-path"},
        ),
        ("B", "md ~/.agents, agents.ste unset", add_in(off, " See ~/.agents/rules."), {"stderr": "no-home-ref"}),
        ("B", "home repo md long sentence", edit(h / ".agents/rules/shell.md", line, line + "\n\n" + LONG_NEW, h), six),
        (
            "B",
            "home worktree md contraction",
            edit(s.worktree / ".agents/rules/shell.md", line, line + " Don't use it.", s.worktree),
        ),
        ("P", "commit semicolon, agents.ste unset", bash('git commit -m "fix: resolve path; cache it"', off)),
        (
            "B",
            "commit semicolon, home repo",
            bash('git commit -m "fix: resolve path; cache it"', h),
            {"stderr": "ste(8.1)"},
        ),
        (
            "B",
            "git -C opted-in repo from an unset cwd",
            bash('git -C ../project commit -m "fix: resolve path; cache it"', off),
            {"stderr": "ste(8.1)"},
        ),
        (
            "P",
            "git -C unset repo from an opted-in cwd",
            bash("git -C " + str(off) + ' commit -m "fix: resolve path; cache it"', p),
        ),
        ("P", "gh comment contraction, agents.ste unset", bash('gh issue comment 1 --body "It\'s fixed."', off)),
        (
            "B",
            "commit AI co-author, agents.ste unset",
            bash('git commit -m "fix: resolve path once" -m "Co-authored-by: Claude <noreply@anthropic.com>"', off),
            {"stderr": "no-ai-credit"},
        ),
        (
            "B",
            "commit em dash, agents.ste unset",
            bash('git commit -m "fix: a ' + EM + ' b"', off),
            {"stderr": "no-dash"},
        ),
        (
            "B",
            "cd to an opted-in repo, then commit",
            bash('cd ../project && git commit -m "fix: resolve path; cache it"', off),
            {"stderr": "ste(8.1)"},
        ),
        (
            "P",
            "cd to an unset repo, then commit",
            bash("cd " + str(off) + ' && git commit -m "fix: resolve path; cache it"', p),
        ),
        (
            "B",
            "cd in a pipeline keeps the directory",
            bash("cd " + str(off) + ' | cat && git commit -m "fix: resolve path; cache it"', p),
            {"stderr": "ste(8.1)"},
        ),
        (
            "B",
            "cd $HOME, then commit",
            bash('cd $HOME; git commit -m "fix: resolve path; cache it"', off),
            {"stderr": "ste(8.1)"},
        ),
        ("P", "cd - keeps the directory", bash('cd - && git commit -m "fix: resolve path; cache it"', off)),
        (
            "B",
            "cd, then commit -F a relative file",
            bash("cd ../project && git commit -F msg-dash.txt", off),
            {"stderr": "no-dash"},
        ),
        (
            "P",
            "home txt file list with no sentence end",
            write_payload(h / ".config/zsh/plugins/defaults/settings.txt", WORD_LIST, h),
            {"silent": True},
        ),
        (
            "P",
            "home Write under .git",
            write_payload(h / ".git/COMMIT_EDITMSG", "fix: x\n\n" + LONG_NEW + " It's done.\n", h),
            {"silent": True},
        ),
        (
            "P",
            "home skill with a long description",
            write_payload(h / ".agents/skills/demo/SKILL.md", SKILL, h),
            {"silent": True},
        ),
        (
            "B",
            "tracked md through an ignored link",
            edit(h / "docs/ignored.md/shell.md", line, line + " Don't use it.", h),
        ),
    ]
    return [(hook, exp, name, payload, opt[0] if opt else {}) for exp, name, payload, *opt in cases]


def diff_cases(s):
    old = write(s.root / "diff/old.md", "# Doc\n\nOld text.\n")
    bad = write(s.root / "diff/bad.md", "# Doc\n\nOld text. It's new.\n")
    return [
        (
            "check-writing.sh",
            "B",
            "--diff adds a contraction",
            None,
            {"args": ["--diff", str(old), str(bad), "doc.md"]},
        ),
        ("check-writing.sh", "P", "--diff with no change", None, {"args": ["--diff", str(old), str(old), "doc.md"]}),
    ]


def comment_cases(s):
    home = s.root / "commenthome"
    (home / ".config").mkdir(parents=True)
    (home / ".config/git").symlink_to(REPO / ".config/git")
    (home / ".agents").mkdir()
    (home / ".agents/hooks").symlink_to(HOOKS)
    env = {**os.environ, "HOME": str(home), "GIT_CONFIG_NOSYSTEM": "1", "AI_AGENT": "test"}
    for name in ["XDG_CONFIG_HOME", "GIT_CONFIG_GLOBAL", "CLAUDECODE"]:
        env.pop(name, None)
    person = {**env, "AI_AGENT": ""}
    git = GIT + ["-c", "commit.gpgsign=false"]
    labels = "-- Files\nlocal a = 1\n-- Windows\nlocal b = 2\n-- Search\nlocal c = 3\n"
    sentence = "-- the walk above also cleared the status, so refresh it\n"
    base = {
        "plain.lua": "local a = 1 -- 15 minutes\nlocal b = 2\n",
        "labels.lua": labels,
        "docs.lua": "---@param a string\nlocal function f(a) end\n",
        "old.lua": sentence + "local a = 1\n",
        "docs/one.ts": "/** Adds. */\nconst a = 1\n",
        "bare/one.ts": "const a = 1\n",
        ".gitattributes": "gen.lua linguist-generated\n",
    }

    def commit(name, change, args=(), before=(), run_env=env, remote=True):
        work = s.root / "comments" / name

        def call(*command, check=True):
            subprocess.run(git + ["-C", str(work), *command], check=check, env=person, capture_output=True)

        for rel, text in base.items():
            write(work / rel, text)
        subprocess.run(git + ["init", "-q", str(work)], check=True, env=person)
        if remote:
            call("remote", "add", "origin", "https://example.com/a.git")
        call("add", "-A")
        call("commit", "-qm", "init")
        for command in before:
            call(*command, check=False)
        for rel, text in change.items():
            write(work / rel, text)
        call("add", "-A")
        return {"cmd": git + [*args, "commit", "-qm", "change"], "cwd": work, "base_env": run_env}

    added = {"plain.lua": sentence + base["plain.lua"]}
    branch = [
        ["switch", "-qc", "side"],
        ["rm", "-q", "docs.lua"],
        ["commit", "-qm", "side"],
        ["switch", "-q", "main"],
        ["merge", "-q", "--no-ff", "--no-commit", "side"],
    ]
    skipped = commit("no-verify", added)
    skipped["cmd"] = [*skipped["cmd"], "--no-verify"]
    blocked = {"check": lambda r: r.returncode == 1 and "code(no-comment)" in r.stderr}
    cases = [
        ("E", "a sentence", commit("sentence", added)),
        ("E", "a sentence with --no-verify", skipped),
        ("E", "a label in a file with no labels", commit("label", {"plain.lua": "-- Files\nlocal a = 1\n"})),
        ("P", "a label in a file with labels", commit("labels", {"labels.lua": labels + "-- Tabs\nlocal d = 4\n"})),
        ("E", "a sentence in a file with labels", commit("mixed", {"labels.lua": labels + sentence})),
        (
            "P",
            "a doc comment in a file with docs",
            commit("doc", {"docs.lua": base["docs.lua"] + "---@type string\nlocal x\n"}),
        ),
        ("P", "a new file beside files with docs", commit("new-doc", {"docs/two.ts": "/** Reads. */\nconst b = 1\n"})),
        ("E", "a new file beside files with no docs", commit("new", {"bare/two.ts": "/** Reads. */\nconst b = 1\n"})),
        ("P", "a comment that moves to another file", commit("move", {"old.lua": "local a = 1\n", **added})),
        (
            "P",
            "a new indent and word in an old comment",
            commit("edit", {"old.lua": "do\n  " + sentence.replace("walk", "scan") + "end\n"}),
        ),
        ("P", "a generated file", commit("generated", {"gen.lua": sentence})),
        (
            "P",
            "a license header",
            commit("license", {"new.lua": "-- Copyright 2026 A\n-- SPDX-License-Identifier: MIT\nlocal a = 1\n"}),
        ),
        ("P", "agents.comments=true", commit("allowed", added, ["-c", "agents.comments=true"])),
        ("P", "a commit of a person", commit("person", added, run_env=person)),
        ("P", "a repository with no remote", commit("local", added, remote=False)),
        ("P", "a merge", commit("merge", added, before=branch)),
        (
            "P",
            "a squash merge with -m",
            commit("squash", added, before=[*branch[:-1], ["merge", "-q", "--squash", "side"]]),
        ),
    ]
    return [("check-comments", exp, name, None, {**opt, **(blocked if exp == "E" else {})}) for exp, name, opt in cases]


def package_manager_cases(s):
    hook = "check-package-manager.sh"
    npm, pnpm, both, none = (s.root / "pm" / name for name in ("npm", "pnpm", "both", "none"))
    write(npm / "package-lock.json", "{}")
    write(npm / ".git" / "HEAD", "")
    write(npm / "src" / "index.ts", "")
    write(pnpm / "pnpm-lock.yaml", "")
    write(both / "package-lock.json", "{}")
    write(both / "pnpm-lock.yaml", "")
    write(none / ".git" / "HEAD", "")
    rows = [
        ("B", "pnpm script in an npm repository", "pnpm check:types", npm),
        ("B", "pnpm add in a subfolder of an npm repository", "FORCE_COLOR=1 pnpm add zod", npm / "src"),
        ("B", "cd into an npm repository, then pnpm", f"cd {npm} && pnpm install", pnpm),
        ("B", "pnpm -C points at an npm repository", f"pnpm -C {npm} install", pnpm),
        ("B", "cd with a variable that is set", 'cd "$PM_NPM" && pnpm install', pnpm),
        ("P", "cd with a variable that is not set", 'cd "$PM_UNSET" && pnpm install', pnpm),
        ("P", "npm in an npm repository", "npm run check && npm install zod", npm),
        ("P", "registry lookup with another manager", "npm view zod version", pnpm),
        ("P", "global install with another manager", "npm install -g typescript", pnpm),
        ("P", "manager name inside an argument", "echo pnpm install", npm),
        ("P", "bun runs a script file", "bun scripts/build.ts", npm),
        ("P", "lockfiles of two managers", "pnpm install", both),
        ("P", "no lockfile", "pnpm install", none),
    ]
    return [
        (hook, exp, name, bash(cmd, cwd), {"silent": exp == "P", "env": {"PM_NPM": str(npm)}})
        for exp, name, cmd, cwd in rows
    ]


def budget_cases(s):
    hook = "check-context-budgets.sh"
    rules = s.home / ".agents/rules"
    memory = s.home / ".claude/projects/-other-project/memory"
    write(memory / "note.md", "# Note\n\nCAP\n")
    write(memory / "MEMORY.md", "# Memory\n\nCAP\n")

    def post(fp):
        return {
            "tool_name": "Write",
            "hook_event_name": "PostToolUse",
            "tool_input": {"file_path": str(fp), "content": ""},
        }

    def context(r):
        ctx = json.loads(r.stdout)["hookSpecificOutput"]
        return ctx["hookEventName"] == "PostToolUse" and "above target" in ctx["additionalContext"]

    return [
        (hook, "B", "cap breach", post(rules / "cap.md"), {"stderr": "hard cap"}),
        (hook, "P", "target breach reaches the model", post(rules / "target.md"), {"check": context}),
        (hook, "P", "clean rule", post(rules / "clean.md"), {"silent": True}),
        (hook, "P", "nested mods CLAUDE.md is measured", post(s.home / ".claude/mods/CLAUDE.md"), {"check": context}),
        (hook, "P", "gitignored rule", post(rules / "ignored.md"), {"silent": True}),
        (hook, "P", "plan", post(s.home / ".agents/plans/plan.md"), {"silent": True}),
        (hook, "P", "non-agentic md", post(s.home / "docs/notes.md"), {"silent": True}),
        (hook, "P", "memory note of another project", post(memory / "note.md"), {"silent": True}),
        (hook, "B", "memory index of another project", post(memory / "MEMORY.md"), {"stderr": "hard cap"}),
        (
            hook,
            "B",
            "skipped folder then ..",
            post(s.home / ".claude/jobs/../../.agents/rules/cap.md"),
            {"stderr": "hard cap"},
        ),
        (
            hook,
            "B",
            "link from a skipped folder",
            post(s.home / ".claude/worktrees/rules/cap.md"),
            {"stderr": "hard cap"},
        ),
    ] + real_budget_cases(s)


def real_budget_cases(s):
    script = REPO / ".agents/skills/agent-config/scripts/count_tokens.py"
    if not script.is_file():
        return []
    home = s.root / "real"
    write(home / ".agents/skills/agent-config/scripts/count_tokens.py", script.read_text(encoding="utf-8"))
    skill = write(home / ".agents/skills/demo/SKILL.md", SKILL)
    repo(home, {})
    post = {
        "tool_name": "Write",
        "hook_event_name": "PostToolUse",
        "tool_input": {"file_path": str(skill), "content": ""},
    }
    return [
        (
            "check-context-budgets.sh",
            "P",
            "skill with a long description, real counter",
            post,
            {"env": {"HOME": str(home)}, "check": lambda r: "hard cap" not in r.stderr},
        )
    ]


def format_cases(s):
    log, ts_log = s.root / "oxfmt.log", s.root / "oxfmt-ts.log"
    tailwind_log = s.root / "oxfmt-tailwind.log"
    hook = "format-edited-file.sh"
    config = repo(s.root / "oxconfig", {"src/a.ts": "export const a = 1\n", "oxfmt.config.ts": "export default {}\n"})
    write(s.root / "oxfmt-bin/oxfmt", OXFMT_STUB, 0o755)
    tailwind = repo(
        s.root / "oxtailwind",
        {
            "src/a.ts": "export const a = 1\n",
            ".oxfmtrc.json": '{"overrides": [{"files": ["*.ts"], "options": {"sortTailwindcss": true}}]}\n',
        },
    )
    path = f"{s.root / 'oxfmt-bin'}:{os.environ.get('PATH', '')}"
    write(s.bin / "ruff", OXFMT_STUB, 0o755)
    nested = repo(s.root / "ruffconfig", {"tools/ruff.toml": "", "tools/a.py": "a = 1\n", "b.py": "b = 1\n"})
    pyproject = repo(s.root / "ruffproject", {"pyproject.toml": "[tool.ruff]\n", "src/a.py": "a = 1\n"})
    bare = repo(s.root / "noruff", {"pyproject.toml": "[project]\n", "a.py": "a = 1\n"})

    def formats(label, fp):
        stub_log = s.root / f"ruff-{label.replace(' ', '-')}.log"
        return (hook, "P", label, edited(fp), {"env": {"STUB_LOG": str(stub_log)}, "check": ran(stub_log)})

    def skips(label, fp):
        stub_log = s.root / f"ruff-{label.replace(' ', '-')}.log"
        check = {"env": {"STUB_LOG": str(stub_log)}, "check": lambda r: not stub_log.exists()}
        return (hook, "P", label, edited(fp), check)

    def ran(path):
        return lambda r: path.is_file() and path.read_text().strip() == "local"

    def edited(fp):
        return {"tool_name": "Edit", "tool_input": {"file_path": str(fp)}}

    return [
        (
            hook,
            "P",
            "project oxfmt never runs",
            edited(s.project / "src/utils.ts"),
            {"env": {"STUB_LOG": str(log), "PATH": path}, "check": ran(log)},
        ),
        (
            hook,
            "P",
            "oxfmt.config.ts never runs",
            edited(config / "src/a.ts"),
            {"env": {"STUB_LOG": str(ts_log), "PATH": path}, "check": lambda r: not ts_log.exists()},
        ),
        (
            hook,
            "P",
            "oxfmt config with a Tailwind option never runs",
            edited(tailwind / "src/a.ts"),
            {"env": {"STUB_LOG": str(tailwind_log), "PATH": path}, "check": lambda r: not tailwind_log.exists()},
        ),
        formats("nested ruff.toml enables ruff", nested / "tools/a.py"),
        formats("pyproject tool.ruff enables ruff", pyproject / "src/a.py"),
        skips("ruff config beside the file only", nested / "b.py"),
        skips("no ruff config", bare / "a.py"),
    ]


def question_cases(s):
    hook = "check-question.sh"

    def stop(text, **extra):
        return {"hook_event_name": "Stop", "last_assistant_message": text, **extra}

    attended = {"env": {"CLAUDE_CODE_ENTRYPOINT": "cli"}}
    blocked = {**attended, "stderr": "question tool"}
    return [
        (hook, "B", "closing approval question", stop("Done.\n\nDo you want me to fold it into `a1b2c3d`?"), blocked),
        (
            hook,
            "B",
            "approval question before the status line of a background job",
            stop("Done.\n\nShould I push the two commits?\n\nresult: Fixes made, and the push needs your OK"),
            blocked,
        ),
        (
            hook,
            "P",
            "question in the middle",
            stop("Do you want me to push?\n\nI pushed it, because you said yes."),
            attended,
        ),
        (hook, "P", "quoted question", stop('The rule bans "Do you want me to push?" at the end.'), attended),
        (hook, "P", "question in code", stop("Text.\n\n```\nShould I push?\n```"), attended),
        (hook, "B", "choice question", stop("Do you want to keep the file, or move it?"), blocked),
        (hook, "P", "open question", stop("Which name do you use for the studio?"), attended),
        (hook, "P", "second stop of a turn", stop("Shall I push?", stop_hook_active=True), attended),
        (hook, "P", "print run", stop("Shall I push?"), {"env": {"CLAUDE_CODE_ENTRYPOINT": "sdk-cli"}}),
        (hook, "P", "no message", {"hook_event_name": "Stop"}, attended),
    ]


def commit_question_cases(s):
    hook = "check-commit-question.sh"
    plain, loaded, read = (s.root / f"commit-{n}.jsonl" for n in ("plain", "loaded", "read"))
    write(plain, '{"type":"user","message":{"content":"the commit skill"}}\n')
    write(loaded, '{"type":"assistant","message":{"content":[{"name":"Skill","input":{"skill":"commit"}}]}}\n')
    write(read, '{"type":"assistant","input":{"file_path":"~/.agents/skills/commit/SKILL.md"}}\n')

    def ask(transcript, *questions):
        return {
            "hook_event_name": "PreToolUse",
            "tool_name": "AskUserQuestion",
            "transcript_path": str(transcript),
            "tool_input": {"questions": [{"question": q} for q in questions]},
        }

    commit = "Commit the parser fix as `fix(core): read empty files`?"
    fold = "Fold the test into `a1b2c3d` `fix(core): read empty files`?"
    unloaded = {"stderr": "not loaded"}
    return [
        (hook, "B", "commit question with no skill", ask(plain, commit), unloaded),
        (hook, "B", "fold question with no skill", ask(plain, fold), unloaded),
        (hook, "B", "commit request inside a question", ask(plain, "Tests pass. Should I commit the fix?"), unloaded),
        (hook, "P", "commit question with the skill", ask(loaded, commit), {}),
        (hook, "P", "commit question after a read of the skill", ask(read, commit), {}),
        (hook, "B", "two commit questions in one dialog", ask(loaded, commit, fold), {"stderr": "holds 2"}),
        (hook, "P", "push question", ask(plain, "Push the three commits to `origin/main`?"), {}),
        (hook, "P", "question about a commit rule", ask(plain, "How should agents commit?"), {}),
        (hook, "P", "fold that is no commit", ask(plain, "Should the sidebar fold by default?"), {}),
        (hook, "P", "no transcript", ask(s.root / "missing.jsonl", commit), {}),
        (hook, "P", "no questions", {"hook_event_name": "PreToolUse", "tool_input": {}}, {}),
    ]


def name_session_cases(s):
    hook = "name-session.sh"
    if any(
        Path(d, "claude").exists()
        for d in (os.environ.get("HOMEBREW_PREFIX", "/opt/homebrew") + "/bin", "/usr/local/bin")
    ):
        return []
    log = s.root / "claude.log"
    state = s.root / "state/name-session"
    session = "11111111-2222-3333-4444-555555555555"

    def payload(title, sid=session, prompt="fix the login bug"):
        return {
            "session_id": sid,
            "transcript_path": "/dev/null",
            "hook_event_name": "UserPromptSubmit",
            "session_title": title,
            "prompt": prompt,
        }

    def named(r):
        out = json.loads(r.stdout)["hookSpecificOutput"]["sessionTitle"]
        return out.startswith("fix-login-bug") and "--no-session-persistence" in log.read_text()

    def stale_lock():
        state.mkdir(parents=True, exist_ok=True)
        lock = state / "index.lock"
        lock.mkdir(exist_ok=True)
        old = time.time() - 60
        os.utime(lock, (old, old))

    def index():
        path = state / "index.tsv"
        return path.read_text() if path.is_file() else ""

    def claimed(r):
        return "held-title\t2222" in index()

    def row(sid, harness):
        def check(r):
            title = json.loads(r.stdout)["hookSpecificOutput"]["sessionTitle"]
            rows = [line.split("\t") for line in index().splitlines()]
            return title.startswith("fix-login-bug") and [title, sid, harness] in [cols[:3] for cols in rows]

        return check

    starter = subprocess.Popen(
        ["sh", "-c", "sleep 120; :", "sh", "--no-session-persistence"],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    s.procs.append(starter)
    gone = subprocess.Popen(["true"])
    gone.wait()
    saves_nothing = {"STUB_LOG": str(log), "CLAUDE_CODE_STARTER_SAVES_NOTHING": "1"}
    np_sid, inherit_sid, dead_sid = (f"{n}7777777-0000-0000-0000-000000000000" for n in (7, 8, 9))

    def absent(sid):
        return lambda r: sid not in index() and sid not in (log.read_text() if log.is_file() else "")

    env = {"STUB_LOG": str(log)}
    pi = {**env, "PI_CODING_AGENT": "true"}
    return [
        (
            hook,
            "P",
            "--pi runs under pi",
            payload("", sid="pi-55555555"),
            {"args": ["--pi"], "env": pi, "check": row("pi-55555555", "pi"), "serial": True},
        ),
        (
            hook,
            "P",
            "no harness flag under pi is skipped",
            payload("", sid="66666666-0000-0000-0000-000000000000"),
            {"env": pi, "silent": True},
        ),
        (hook, "P", "slash prompt is skipped", payload("", prompt="/help "), {"env": env, "silent": True}),
        (
            hook,
            "P",
            "slash prompt with text names the session",
            payload("", sid="99999999-0000-0000-0000-000000000000", prompt="/doctor prompt-audit"),
            {"env": env, "check": named},
        ),
        (
            hook,
            "P",
            "nested claude names the session",
            payload("", sid="33333333-0000-0000-0000-000000000000"),
            {"env": env, "check": named},
        ),
        (
            hook,
            "P",
            "stale index lock is broken",
            payload("held-title", sid="22222222-0000-0000-0000-000000000000"),
            {"env": env, "setup": stale_lock, "check": claimed, "serial": True},
        ),
        (
            hook,
            "E",
            "TERM ends the hook before a claim",
            payload("", sid="44444444-0000-0000-0000-000000000000"),
            {"env": {**env, "STUB_SLEEP": "1"}, "term": 0.3, "check": lambda r: "44444444" not in index()},
        ),
        (
            hook,
            "P",
            "--no-session-persistence run is skipped",
            payload("", sid=np_sid),
            {
                "env": {**saves_nothing, "CLAUDE_PID": str(starter.pid)},
                "silent": True,
                "check": absent(np_sid),
                "serial": True,
            },
        ),
        (
            hook,
            "P",
            "saves-nothing variable with no live starter is skipped",
            payload("", sid=dead_sid),
            {
                "env": {**saves_nothing, "CLAUDE_PID": str(gone.pid)},
                "silent": True,
                "check": absent(dead_sid),
                "serial": True,
            },
        ),
        (
            hook,
            "P",
            "inherited saves-nothing variable on a persistent run is named",
            payload("", sid=inherit_sid),
            {
                "env": {**saves_nothing, "CLAUDE_PID": str(os.getpid())},
                "check": row(inherit_sid, "claude"),
                "serial": True,
            },
        ),
    ]


def prepush_cases(s):
    hook = REPO / ".config/git/hooks/pre-push"
    needs = [hook, REPO / ".config/commitlint", REPO / ".oxfmtrc.json"]
    bins = ["commitlint", "oxfmt", "shellcheck", "shfmt", "betterleaks"]
    if not all(p.exists() for p in needs) or not all(shutil.which(b) for b in bins):
        return []
    files = {
        "bin/a.sh": "#!/bin/sh\n\necho a\n",
        "docs/a.md": "# A\n\nRun the hook.\n",
        ".config/defaults/config.sh": "#!/usr/bin/env bash\n\necho ok\n",
    }
    for src in [
        hook,
        REPO / ".oxfmtrc.json",
        *(REPO / ".config/commitlint").iterdir(),
        HOOKS / "check-writing.sh",
        *(HOOKS / "lib").glob("*.py"),
    ]:
        rel = Path(".agents/hooks", src.relative_to(HOOKS)) if src.is_relative_to(HOOKS) else src.relative_to(REPO)
        files[str(rel)] = src.read_text(encoding="utf-8")
    push = s.root / "push"
    for name, text in files.items():
        write(push / name, text, 0o755 if name.endswith(("pre-push", ".sh")) else None)
    repo(push, {})
    old = subprocess.run(
        GIT + ["-C", str(push), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    subprocess.run(GIT + ["-C", str(push), "update-ref", "refs/remotes/origin/main", old], check=True)
    write(push / "docs/a.md", "# A\n\nRun the hook.\n\nKeep the hook fast.\n")
    write(push / "bin/a.sh", "#!/bin/sh\n\necho a\necho b\n")
    subprocess.run(GIT + ["-C", str(push), "commit", "-qam", "chore: update the docs"], check=True)
    new = subprocess.run(
        GIT + ["-C", str(push), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    env = {**os.environ, "TMPDIR": str(s.root / "tmp") + "/"}
    opt = {
        "cmd": [str(push / ".config/git/hooks/pre-push"), "origin", "x"],
        "cwd": push,
        "base_env": env,
        "stdin": f"refs/heads/main {new} refs/heads/main {old}\n",
        "limit": PUSH_LIMIT,
        "serial": True,
        "check": lambda r: r.returncode == 0,
    }
    gone = {
        **opt,
        "stdin": f"(delete) {'0' * 40} refs/heads/old {old}\n",
        "setup": lambda: write(push / "bin/b.sh", "#!/bin/sh\nif\n"),
    }
    gone.pop("limit")
    drafts = {**opt, "setup": lambda: ((push / "bin/a.sh").unlink(), write(push / "draft.json", '{"a":1,\n\n"b":2}'))}
    drafts.pop("limit")
    write(push / "bin/a.sh", "#!/bin/sh\nif\n")
    subprocess.run(GIT + ["-C", str(push), "commit", "-qam", "chore: break the script"], check=True)
    broken = subprocess.run(
        GIT + ["-C", str(push), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    subprocess.run(GIT + ["-C", str(push), "update-ref", "HEAD", new], check=True)
    subprocess.run(GIT + ["-C", str(push), "checkout", new, "--", "bin/a.sh"], check=True)
    masked = {
        **drafts,
        "stdin": f"refs/heads/main {broken} refs/heads/main {old}\n",
        "setup": lambda: write(push / "bin/a.sh", "#!/bin/sh\n\necho a\n"),
        "check": lambda r: r.returncode == 1 and "bin/a.sh" in r.stdout + r.stderr,
    }
    return [
        ("pre-push", "P", f"small push finishes in {PUSH_LIMIT:g} s", None, opt),
        ("pre-push", "P", "uncommitted deletes and drafts do not block a push", None, drafts),
        ("pre-push", "E", "a broken commit fails when the file on disk is correct", None, masked),
        ("pre-push", "P", "branch delete skips the working tree checks", None, gone),
    ]


def config_hook_cases(s):
    if not all(shutil.which(b) for b in ["zizmor", "actionlint", "node"]):
        return []
    home = s.root / "githome"
    (home / ".config").mkdir(parents=True)
    (home / ".config/git").symlink_to(REPO / ".config/git")
    write(home / ".gitconfig", '[includeIf "gitdir:~/Developer/@guello/"]\n\tpath = ~/.config/git/osv.gitconfig\n')
    stubs = s.root / "check-bin"
    write(stubs / "osv-scanner", OSV_STUB, 0o755)
    failing = s.root / "fail-bin"
    for name in ["zizmor", "actionlint"]:
        write(failing / name, FAIL_STUB, 0o755)
    path = os.environ.get("PATH", "")
    env = {
        **os.environ,
        "HOME": str(home),
        "TMPDIR": str(s.root / "tmp") + "/",
        "GIT_CONFIG_NOSYSTEM": "1",
        "NODENV_ROOT": os.environ.get("NODENV_ROOT") or str(Path.home() / ".nodenv"),
        "PATH": f"{stubs}:{path}",
    }
    for name in ["XDG_CONFIG_HOME", "GIT_CONFIG_GLOBAL", "GH_TOKEN", "GITHUB_TOKEN", "ZIZMOR_GITHUB_TOKEN"]:
        env.pop(name, None)
    git = GIT + ["-c", "commit.gpgsign=false"]

    def pushed(name, base, change, hooks_path=False, owner="@guello"):
        work = home / "Developer" / owner / name
        log = home / "Developer" / owner / f"{name}.log"
        subprocess.run(git + ["init", "-q", "--bare", f"{work}.git"], check=True, env=env)
        for rel, text in base.items():
            write(work / rel, text, 0o755 if rel.startswith(".githooks/") else None)
        subprocess.run(git + ["init", "-q", str(work)], check=True, env=env)

        def call(*args):
            subprocess.run(git + ["-C", str(work), *args], check=True, env=env, capture_output=True)

        call("remote", "add", "origin", f"{work}.git")
        if hooks_path:
            call("config", "core.hooksPath", ".githooks")
        call("add", "-A")
        call("commit", "-qm", "init")
        call("push", "-q", "--no-verify", "origin", "main")
        for rel, text in change.items():
            write(work / rel, text)
        call("add", "-A")
        call("commit", "-qm", "change")
        return log, {
            "cmd": ["git", "push", "-q", "origin", "main"],
            "cwd": work,
            "base_env": env,
            "env": {"STUB_LOG": str(log)},
        }

    def blocks(script):
        return lambda r: r.returncode == 1 and f"{script}: " in r.stderr

    _, bad = pushed("bad", {"a.txt": "a\n"}, {".github/workflows/ci.yml": BAD_WORKFLOW})
    _, clean = pushed("clean", {"a.txt": "a\n"}, {".github/workflows/ci.yml": CLEAN_WORKFLOW})
    skip_log, skip = pushed("skip", {".github/workflows/ci.yml": BAD_WORKFLOW}, {"a.txt": "b\n"})
    skip["env"] = {"STUB_LOG": str(skip_log), "PATH": f"{failing}:{env['PATH']}"}
    _, vulnerable = pushed(
        "vulnerable",
        {"pnpm-lock.yaml": LOCKFILE.format("ms", "2.1.3")},
        {"pnpm-lock.yaml": LOCKFILE.format("lodash", "4.17.15")},
    )
    _, client = pushed(
        "client",
        {"pnpm-lock.yaml": LOCKFILE.format("ms", "2.1.3")},
        {"pnpm-lock.yaml": LOCKFILE.format("lodash", "4.17.15")},
        owner="@client",
    )
    repo_log, both = pushed(
        "both",
        {".githooks/pre-push": '#!/bin/sh\ntouch "$STUB_LOG"\n'},
        {".github/workflows/ci.yml": BAD_WORKFLOW},
        hooks_path=True,
    )
    return [
        (
            "check-workflows",
            "E",
            "a workflow finding blocks the push",
            None,
            {**bad, "check": blocks("check-workflows")},
        ),
        ("check-workflows", "P", "a clean workflow passes", None, clean),
        (
            "check-workflows",
            "P",
            "a push with no workflow change runs no tool",
            None,
            {**skip, "check": lambda r: r.returncode == 0 and not skip_log.exists()},
        ),
        (
            "audit-lockfile",
            "E",
            "a lockfile that adds a known vulnerability blocks the push",
            None,
            {**vulnerable, "check": lambda r: blocks("audit-lockfile")(r) and "lodash@4.17.15: GHSA-test" in r.stderr},
        ),
        (
            "audit-lockfile",
            "P",
            "a repository of another owner never runs the check",
            None,
            {**client, "check": lambda r: r.returncode == 0 and "audit-lockfile" not in r.stderr},
        ),
        (
            "check-workflows",
            "E",
            "a local core.hooksPath runs its hook and the global checks",
            None,
            {**both, "check": lambda r: blocks("check-workflows")(r) and repo_log.exists()},
        ),
    ]


def memory_cases(s):
    if not shutil.which("betterleaks"):
        return []
    script = str(REPO / ".agents/skills/agent-memory/scripts/sync.sh")
    git = GIT + ["-c", "commit.gpgsign=false"]
    base = s.root / "memory"
    owner = "fakeowner"
    index = "# Memory\n\n- [Base](base.md) " + EM + " base fact\n"

    def call(*args, cwd=None):
        return subprocess.run(git + list(args), cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()

    def store(path):
        write(path / ".gitattributes", "*.md merge=union\n")
        call("init", "-q", str(path))
        return path

    def project(path, url):
        call("init", "-q", str(path))
        if url:
            call("-C", str(path), "remote", "add", "origin", url)
        call("-C", str(path), "commit", "-q", "--allow-empty", "-m", "init")
        return path

    def slug(path):
        return "".join(c if c.isascii() and c.isalnum() else "-" for c in str(path))

    scanner = base / "shims/betterleaks"
    write(
        scanner,
        f"""#!/bin/sh
[ -z "${{SCAN_FAIL:-}}" ] || exit 2
exec {shutil.which("betterleaks")} "$@"
""",
    )
    scanner.chmod(0o755)

    def env(st, claude, home=None, **more):
        return {
            "AGENTS_MEMORY_DIR": str(st),
            "CLAUDE_CONFIG_DIR": str(claude),
            "GIT_CEILING_DIRECTORIES": str(s.root),
            "HOME": str(home or s.root),
            "PATH": f"{scanner.parent}:{os.environ.get('PATH', '')}",
            **more,
            "BETTERLEAKS_CONFIG_TOML": '[[rules]]\nid = "test"\ndescription = "test"\nregex = "LEAK"\n',
            "GIT_AUTHOR_NAME": "test",
            "GIT_AUTHOR_EMAIL": "test@example.com",
            "GIT_COMMITTER_NAME": "test",
            "GIT_COMMITTER_EMAIL": "test@example.com",
        }

    def files(folder):
        return {p.relative_to(folder).as_posix(): p.read_text() for p in folder.rglob("*") if p.is_file()}

    def link_case(name, args_for, setup=None, check=None, exp="P"):
        root = base / name
        st = store(root / "store")
        claude = root / "claude"
        proj = project(root / "proj", f"git@github.com:{owner}/Proj.git")
        mem = claude / "projects" / slug(proj) / "memory"
        dest = st / owner / "proj"
        ctx = {"root": root, "store": st, "proj": proj, "mem": mem, "dest": dest}
        if setup:
            setup(ctx)
        return (
            script,
            exp,
            name,
            None,
            {
                "cmd": [script, *args_for(ctx)],
                "env": env(st, claude),
                "check": (lambda r: check(ctx, r)) if check else None,
            },
        )

    def linked(ctx):
        return ctx["mem"].is_symlink() and os.readlink(ctx["mem"]) == str(ctx["dest"]) and ctx["dest"].is_dir()

    def fill_local(ctx):
        write(ctx["mem"] / "MEMORY.md", index + "- [Local](note.md) " + EM + " local fact\n")
        write(ctx["mem"] / "note.md", "local note\n")
        write(ctx["mem"] / "only.md", "only local\n")
        write(ctx["mem"] / "same.md", "same\n")

    def fill_store(ctx):
        write(ctx["dest"] / "MEMORY.md", index + "- [Store](store.md) " + EM + " store fact\n")
        write(ctx["dest"] / "note.md", "store note\n")
        write(ctx["dest"] / "same.md", "same\n")

    def clash(ctx, r):
        got = files(ctx["dest"])
        lines = got.get("MEMORY.md", "").splitlines()
        return (
            linked(ctx)
            and got.get("note.md") == "store note\n"
            and got.get("note.local.md") == "local note\n"
            and got.get("only.md") == "only local\n"
            and got.get("same.md") == "same\n"
            and "- [Local](note.local.md) " + EM + " local fact" in lines
            and "- [Store](store.md) " + EM + " store fact" in lines
            and lines.count("- [Base](base.md) " + EM + " base fact") == 1
            and "Saved 1" in r.stdout
        )

    def elsewhere(ctx):
        other = ctx["root"] / "other"
        other.mkdir()
        ctx["mem"].parent.mkdir(parents=True)
        ctx["mem"].symlink_to(other)
        ctx["other"] = other

    def worktree(ctx):
        wt = ctx["root"] / "wt"
        call("-C", str(ctx["proj"]), "worktree", "add", "-q", str(wt), "-b", "wt")
        ctx["wt"] = wt

    def worktree_check(ctx, r):
        return linked(ctx) and not (ctx["mem"].parents[2] / slug(ctx["wt"])).exists()

    https = project(base / "https/proj", f"https://user@github.com/{owner}/Web")
    https_store = store(base / "https/store")
    local_store = store(base / "local/store")
    local_proj = project(s.home / "Developer/@Acme/App", "")
    hidden_proj = project(s.home / ".hidden/proj", f"git@github.com:{owner}/hidden.git")
    outside_proj = project(base / "outside/proj", f"git@github.com:{owner}/outside.git")
    plain_home = base / "plain/home"
    plain_dir = plain_home / "Work/Notes"
    plain_dir.mkdir(parents=True)

    def unsynced(name, proj):
        claude = base / "local" / name
        return (
            script,
            "E",
            f"a project {name} is not synced",
            None,
            {
                "cmd": ["sh", "-c", '"$0" link "$1" && "$0" path "$1"', script, str(proj)],
                "env": env(local_store, claude, s.home),
                "check": lambda r: r.returncode == 1 and not claude.exists() and "Not synced" in r.stdout,
            },
        )

    def old_key(ctx, files):
        old = ctx["store"] / "local/old"
        for name, text in files.items():
            write(old / name, text)
        ctx["mem"].parent.mkdir(parents=True)
        ctx["mem"].symlink_to(old)
        ctx["old"] = old

    def rekey_merge(ctx):
        fill_store(ctx)
        old_key(ctx, {"MEMORY.md": index + "- [Old](note.md) " + EM + " old fact\n", "note.md": "old note\n"})

    def rekey_merged(ctx, r):
        got = files(ctx["dest"])
        lines = got.get("MEMORY.md", "").splitlines()
        return (
            linked(ctx)
            and not ctx["old"].exists()
            and got.get("note.md") == "store note\n"
            and got.get("note.local.md") == "old note\n"
            and "- [Old](note.local.md) " + EM + " old fact" in lines
            and "- [Store](store.md) " + EM + " store fact" in lines
        )

    def review_case(name, commits, status="", expect=None):
        root = base / "review" / name
        st = store(root / "store")
        claude = root / "claude"
        proj = project(root / "proj", f"git@github.com:{owner}/proj.git")
        folder = st / owner / "proj"
        for n, step in enumerate(commits):
            for file, text in step.items():
                write(folder / file, text)
            call("-C", str(st), "add", "-A")
            call("-C", str(st), "commit", "-qm", f"step {n}")
        if status:
            write(st / ".git/memory-sync", status)
        mem = claude / "projects" / slug(proj) / "memory"
        mem.parent.mkdir(parents=True)
        mem.symlink_to(folder)
        due = f"The memory of {owner}/proj is due for a review. Run /agent-memory to update its notes."
        message = due if expect == "Due" else expect
        return (
            script,
            "P",
            f"start notice: {name}",
            {"cwd": str(proj)},
            {
                "args": ["start"],
                "env": env(st, claude),
                "check": lambda r: (json.loads(r.stdout)["systemMessage"] == message) if message else r.stdout == "",
            },
        )

    def notes(count, start=0, text="fact"):
        return {f"n{i}.md": f"{text} {i}\n" for i in range(start, start + count)}

    small = {"MEMORY.md": index}

    def network(name):
        root = base / name
        bare = root / "remote.git"
        call("init", "-q", "--bare", str(bare))
        seed = store(root / "seed")
        write(seed / owner / "proj/MEMORY.md", index)
        write(seed / owner / "proj/base.md", "base\n")
        call("-C", str(seed), "add", "-A")
        call("-C", str(seed), "commit", "-qm", "init")
        call("-C", str(seed), "push", "-q", str(bare), "HEAD:main")
        for clone in "ab":
            call("clone", "-q", str(bare), str(root / clone))
        return root, bare

    def add_fact(clone, name):
        write(clone / owner / "proj" / f"{name}.md", f"fact {name}\n")
        with (clone / owner / "proj/MEMORY.md").open("a") as f:
            f.write(f"- [{name}]({name}.md) {EM} fact {name}\n")

    def syncs(root, *clones):
        steps = " && ".join(f'AGENTS_MEMORY_DIR="{root / c}" "$0" sync' for c in clones)
        return ["sh", "-c", steps, script]

    push_root, push_bare = network("push")
    add_fact(push_root / "a", "pushed")

    def pushed(r):
        subject = call("-C", str(push_bare), "log", "-1", "--format=%s", "main")
        shown = call("-C", str(push_bare), "show", f"main:{owner}/proj/pushed.md")
        status = (push_root / "a/.git/memory-sync").read_text()
        return subject == f"sync: {owner}/proj" and shown == "fact pushed" and status.startswith("synced 1")

    union_root, _ = network("union")
    add_fact(union_root / "a", "alpha")
    add_fact(union_root / "b", "beta")

    def union(r):
        ok = True
        for clone in "ab":
            got = files(union_root / clone / owner / "proj")
            lines = got.get("MEMORY.md", "").splitlines()
            ok = ok and got.get("alpha.md") == "fact alpha\n" and got.get("beta.md") == "fact beta\n"
            ok = ok and f"- [alpha](alpha.md) {EM} fact alpha" in lines and f"- [beta](beta.md) {EM} fact beta" in lines
            ok = ok and "conflict 1" not in (union_root / clone / ".git/memory-sync").read_text()
        return ok

    def in_bare(bare, file):
        return (
            subprocess.run(
                git + ["-C", str(bare), "cat-file", "-e", f"main:{owner}/proj/{file}"], capture_output=True, check=False
            ).returncode
            == 0
        )

    held_root, held_bare = network("held")
    add_fact(held_root / "a", "clean")
    write(held_root / "a" / owner / "proj/leak.md", "LEAK\n")

    def held_back(r):
        status = (held_root / "a/.git/memory-sync").read_text()
        return (
            in_bare(held_bare, "clean.md")
            and not in_bare(held_bare, "leak.md")
            and "held 1\n" in status
            and (held_root / "a" / owner / "proj/leak.md").read_text() == "LEAK\n"
        )

    edit_root, edit_bare = network("held-edit")
    add_fact(edit_root / "b", "remote")
    add_fact(edit_root / "a", "local")
    write(edit_root / "a" / owner / "proj/base.md", "LEAK\n")

    def held_edit(r):
        a = edit_root / "a"
        return (
            call("-C", str(edit_bare), "show", f"main:{owner}/proj/base.md") == "base"
            and in_bare(edit_bare, "local.md")
            and (a / owner / "proj/base.md").read_text() == "LEAK\n"
            and (a / owner / "proj/remote.md").exists()
            and "held 1\n" in (a / ".git/memory-sync").read_text()
        )

    failed_root, failed_bare = network("scan-failed")
    add_fact(failed_root / "a", "kept")

    def scan_failed(r):
        a = failed_root / "a"
        return (
            not in_bare(failed_bare, "kept.md")
            and call("-C", str(a), "log", "-1", "--format=%s") == "init"
            and call("-C", str(a), "diff", "--cached", "--name-only") == ""
            and "held scan\n" in (a / ".git/memory-sync").read_text()
        )

    cleared_root, _ = network("held-cleared")
    write(cleared_root / "a/.git/memory-sync", f"synced {int(time.time())}\nconflict \nunpushed \nheld 1\n")

    conflict_root, conflict_bare = network("conflict")
    (conflict_root / "a" / owner / "proj/base.md").unlink()
    write(conflict_root / "b" / owner / "proj/base.md", "base edited\n")

    def conflicted(r):
        b = conflict_root / "b"
        status = (b / ".git/memory-sync").read_text()
        kept = call("-C", str(b), "show", f"HEAD:{owner}/proj/base.md")
        deleted = (
            subprocess.run(
                git + ["-C", str(conflict_bare), "cat-file", "-e", f"main:{owner}/proj/base.md"],
                capture_output=True,
                check=False,
            ).returncode
            != 0
        )
        return (
            "conflict 1" in status
            and kept == "base edited"
            and (b / owner / "proj/base.md").read_text() == "base edited\n"
            and deleted
            and not (b / ".git/rebase-merge").exists()
        )

    outer = base / "refuse/outer"
    call("init", "-q", str(outer))
    refused = store(outer / "store")
    write(refused / owner / "proj/MEMORY.md", index)

    missing = base / "missing/store"
    start = {"cwd": str(base / "missing"), "session_id": "x", "hook_event_name": "SessionStart"}
    (base / "missing").mkdir(parents=True, exist_ok=True)

    hook_store = store(base / "hooks/.agents/memory")
    hook_mem = s.home / ".claude/projects/-linked-project/memory"
    write(hook_store / owner / "proj/note.md", "# Note\n\nCAP\n")
    write(hook_store / owner / "proj/MEMORY.md", "# Memory\n\nCAP\n")
    hook_mem.parent.mkdir(parents=True)
    hook_mem.symlink_to(hook_store / owner / "proj")
    hook_env = {"env": {"AGENTS_MEMORY_DIR": str(hook_store)}}

    def post(fp):
        return {
            "tool_name": "Write",
            "hook_event_name": "PostToolUse",
            "tool_input": {"file_path": str(fp), "content": ""},
        }

    return [
        link_case(
            "link creates the store folder and the link",
            lambda c: ["link", str(c["proj"])],
            check=lambda c, r: linked(c) and "Linked" in r.stdout,
        ),
        link_case(
            "link replaces an empty real folder",
            lambda c: ["link", str(c["proj"])],
            setup=lambda c: c["mem"].mkdir(parents=True),
            check=lambda c, r: linked(c),
        ),
        link_case(
            "link moves the files of a real folder",
            lambda c: ["link", str(c["proj"])],
            setup=fill_local,
            check=lambda c, r: (
                linked(c)
                and files(c["dest"])
                == {
                    "MEMORY.md": index + "- [Local](note.md) " + EM + " local fact\n",
                    "note.md": "local note\n",
                    "only.md": "only local\n",
                    "same.md": "same\n",
                    ".host": "github.com\n",
                }
            ),
        ),
        link_case(
            "link keeps both files on a name clash",
            lambda c: ["link", str(c["proj"])],
            setup=lambda c: (fill_local(c), fill_store(c)),
            check=clash,
        ),
        link_case(
            "link leaves a link to another folder",
            lambda c: ["link", str(c["proj"])],
            setup=elsewhere,
            check=lambda c, r: os.readlink(c["mem"]) == str(c["other"]) and "left as is" in r.stderr,
        ),
        link_case(
            "link from a linked worktree uses the main repository",
            lambda c: ["link", str(c["wt"])],
            setup=worktree,
            check=worktree_check,
        ),
        link_case(
            "status names a missing link and changes nothing",
            lambda c: ["status", str(c["proj"])],
            check=lambda c, r: (
                f"project: not linked to {c['dest']}" in r.stdout
                and not c["mem"].parent.exists()
                and not c["dest"].exists()
            ),
            exp="E",
        ),
        link_case(
            "status names a conflict",
            lambda c: ["status", str(c["proj"])],
            setup=lambda c: write(c["store"] / ".git/memory-sync", "synced 1\nconflict 1\nunpushed \nheld \n"),
            check=lambda c, r: f"conflict: run git pull --rebase in {c['store']}" in r.stdout,
            exp="E",
        ),
        link_case(
            "path gives the key of an ssh remote",
            lambda c: ["path", str(c["proj"])],
            check=lambda c, r: r.stdout == f"{c['dest']}\n",
        ),
        (
            script,
            "P",
            "path gives the key of an https remote",
            None,
            {
                "cmd": [script, "path", str(https)],
                "env": env(https_store, base / "https/claude"),
                "check": lambda r: r.stdout == f"{https_store / owner / 'web'}\n",
            },
        ),
        (
            script,
            "P",
            "a project with no origin under the home gets a local key",
            None,
            {
                "cmd": [script, "link", str(local_proj)],
                "env": env(local_store, base / "local/claude", s.home),
                "check": lambda r: (
                    os.readlink(base / "local/claude/projects" / slug(local_proj) / "memory")
                    == str(local_store / "local/developer/acme/app")
                ),
            },
        ),
        (
            script,
            "P",
            "a folder outside a repository gets a local key from its own path",
            None,
            {
                "cmd": [script, "link", str(plain_dir)],
                "env": {**env(local_store, base / "plain/claude"), "HOME": str(plain_home)},
                "check": lambda r: (
                    os.readlink(base / "plain/claude/projects" / slug(plain_dir) / "memory")
                    == str(local_store / "local/work/notes")
                ),
            },
        ),
        unsynced("under a hidden folder", hidden_proj),
        unsynced("outside the home", outside_proj),
        link_case(
            "a key change moves the old store folder",
            lambda c: ["link", str(c["proj"])],
            setup=lambda c: old_key(c, {"MEMORY.md": index, "base.md": "base\n"}),
            check=lambda c, r: (
                linked(c)
                and not c["old"].exists()
                and files(c["dest"]) == {"MEMORY.md": index, "base.md": "base\n", ".host": "github.com\n"}
            ),
        ),
        link_case(
            "a key change onto a folder with files loses nothing",
            lambda c: ["link", str(c["proj"])],
            setup=rekey_merge,
            check=rekey_merged,
        ),
        review_case(
            "index over target",
            [{"MEMORY.md": index + ("- [Long](long.md) " + EM + " " + "x" * 120 + "\n") * 20}],
            expect="Due",
        ),
        review_case("no review date and five notes", [{**small, **notes(5)}], expect="Due"),
        review_case(
            "old review date and five later changes",
            [{**small, **notes(5)}, {".reviewed": "2020-01-01\n"}, {**notes(5, text="new")}],
            expect="Due",
        ),
        review_case(
            "old review date and four later changes",
            [{**small, **notes(5)}, {".reviewed": "2020-01-01\n"}, {**notes(4, text="new")}],
        ),
        review_case(
            "recent review date",
            [{**small, **notes(5)}, {".reviewed": time.strftime("%Y-%m-%d") + "\n"}, {**notes(5, text="new")}],
        ),
        review_case(
            "a conflict comes first",
            [{**small, **notes(5)}],
            status="synced 1\nconflict 1\nunpushed \n",
            expect=f"The memory sync stopped on a conflict. Run git pull --rebase in {base / 'review/a conflict comes first/store'}, then resolve it.",
        ),
        (
            script,
            "P",
            "sync commits and pushes",
            None,
            {"cmd": syncs(push_root, "a"), "env": env(push_root / "a", push_root / "claude"), "check": pushed},
        ),
        (
            script,
            "P",
            "two clones merge their index lines",
            None,
            {
                "cmd": syncs(union_root, "a", "b", "a"),
                "env": env(union_root / "a", union_root / "claude"),
                "check": union,
            },
        ),
        (
            script,
            "P",
            "a delete against an edit records a conflict and keeps the edit",
            None,
            {
                "cmd": syncs(conflict_root, "a", "b"),
                "env": env(conflict_root / "a", conflict_root / "claude"),
                "check": conflicted,
            },
        ),
        (
            script,
            "P",
            "a new note with a secret is held back and the rest syncs",
            None,
            {"cmd": syncs(held_root, "a"), "env": env(held_root / "a", held_root / "claude"), "check": held_back},
        ),
        (
            script,
            "P",
            "a changed note with a secret is held back and the pull still works",
            None,
            {"cmd": syncs(edit_root, "b", "a"), "env": env(edit_root / "a", edit_root / "claude"), "check": held_edit},
        ),
        (
            script,
            "P",
            "a failed secret scan commits nothing",
            None,
            {
                "cmd": syncs(failed_root, "a"),
                "env": env(failed_root / "a", failed_root / "claude", SCAN_FAIL="1"),
                "check": scan_failed,
            },
        ),
        (
            script,
            "P",
            "a sync with nothing held clears the held count",
            None,
            {
                "cmd": [script, "sync", "--throttle"],
                "env": env(cleared_root / "a", cleared_root / "claude"),
                "check": lambda r: "held \n" in (cleared_root / "a/.git/memory-sync").read_text(),
            },
        ),
        review_case(
            "held files come before a review",
            [{**small, **notes(5)}],
            status="synced 1\nconflict \nunpushed \nheld 2\n",
            expect=f"The memory sync found possible secrets and held back 2 files. Run git status inside {base / 'review/held files come before a review/store'} to see them.",
        ),
        review_case(
            "a failed scan comes before a review",
            [{**small, **notes(5)}],
            status="synced 1\nconflict \nunpushed \nheld scan\n",
            expect="The memory sync stopped because the secret scan failed. Check that betterleaks and jq are installed.",
        ),
        (
            script,
            "P",
            "a store in a work tree that does not ignore it is refused",
            None,
            {
                "cmd": [script, "sync"],
                "env": env(refused, base / "refuse/claude"),
                "stderr": "refused",
                "check": lambda r: (
                    subprocess.run(
                        ["git", "-C", str(refused), "rev-parse", "-q", "--verify", "HEAD"],
                        capture_output=True,
                        check=False,
                    ).returncode
                    != 0
                ),
            },
        ),
        (
            script,
            "P",
            "no store is a fast no-op",
            start,
            {
                "args": ["start"],
                "env": env(missing, base / "missing/claude"),
                "silent": True,
                "limit": 1.0,
                "serial": True,
                "check": lambda r: not (base / "missing/claude").exists(),
            },
        ),
        (
            "check-writing.sh",
            "P",
            "memory index through the store link",
            write_payload(
                hook_mem / "MEMORY.md", "# Memory\n\n- [Fact](fact.md) " + EM + " see " + USERS + "alice/x\n", s.home
            ),
            {**hook_env, "silent": True},
        ),
        (
            "check-context-budgets.sh",
            "P",
            "memory note through the store link",
            post(hook_mem / "note.md"),
            {**hook_env, "silent": True},
        ),
        (
            "check-context-budgets.sh",
            "B",
            "memory index through the store link",
            post(hook_mem / "MEMORY.md"),
            {**hook_env, "stderr": "hard cap"},
        ),
    ]


def run(s, case):
    hook, exp, name, payload, opt = case
    if opt.get("setup"):
        opt["setup"]()
    env = {**opt.get("base_env", s.env), **opt.get("env", {})}
    cmd = opt.get("cmd") or [str(HOOKS / hook)] + opt.get("args", [])
    data = opt["stdin"] if "stdin" in opt else json.dumps(payload) if payload is not None else ""
    cwd = str(opt.get("cwd") or (payload or {}).get("cwd") or s.root)
    start = time.monotonic()
    if opt.get("term"):
        stdin = write(s.root / "term.json", data)
        with stdin.open() as source:
            proc = subprocess.Popen(
                cmd, stdin=source, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env, cwd=cwd
            )
        time.sleep(opt["term"])
        proc.terminate()
        out, err = proc.communicate(timeout=30)
        result = subprocess.CompletedProcess(cmd, proc.returncode, out, err)
    else:
        result = subprocess.run(
            cmd, input=data, capture_output=True, text=True, env=env, cwd=cwd, timeout=60, check=False
        )
    elapsed = time.monotonic() - start
    got = {0: "P", 2: "B"}.get(result.returncode, "E")
    problems = []
    if opt.get("limit") and elapsed > opt["limit"]:
        problems.append(f"took {elapsed:.2f} s, limit {opt['limit']:g} s")
    if got != exp:
        problems.append(f"expected {exp}, got {got} (rc {result.returncode})")
    if opt.get("stderr") and opt["stderr"] not in result.stderr:
        problems.append(f"stderr lacks {opt['stderr']!r}")
    if opt.get("silent") and (result.stdout or result.stderr):
        problems.append("expected no output")
    if opt.get("check"):
        try:
            ok = opt["check"](result)
        except Exception as error:  # noqa: BLE001
            ok = False
            problems.append(f"check raised {error!r}")
        if not ok:
            problems.append("check failed")
    return hook, name, problems, result


def main():
    verbose = "-v" in sys.argv
    cache = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
    cache.mkdir(parents=True, exist_ok=True)
    root = Path(tempfile.mkdtemp(prefix="hook-tests.", dir=cache)).resolve()
    s = None
    try:
        s = Sandbox(root)
        cases = (
            writing_cases(s)
            + diff_cases(s)
            + comment_cases(s)
            + package_manager_cases(s)
            + budget_cases(s)
            + format_cases(s)
            + question_cases(s)
            + commit_question_cases(s)
            + name_session_cases(s)
            + prepush_cases(s)
            + config_hook_cases(s)
            + memory_cases(s)
        )
        serial = [c for c in cases if c[4].get("serial") or c[4].get("term")]
        parallel = [c for c in cases if c not in serial]
        with ThreadPoolExecutor(max_workers=os.cpu_count() or 8) as pool:
            chain = pool.submit(lambda: [run(s, c) for c in serial])
            results = list(pool.map(lambda c: run(s, c), parallel)) + chain.result()
    finally:
        for proc in s.procs if s else []:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()
        shutil.rmtree(root, ignore_errors=True)
    failed = [r for r in results if r[2]]
    for hook, name, problems, result in results:
        if problems or verbose:
            mark = "FAIL" if problems else "ok"
            print(f"{mark:4} {hook}: {name.splitlines()[0][:90]}")
            for p in problems:
                print(f"     {p}")
            if problems and result.stderr:
                print("     stderr: " + result.stderr.strip().replace("\n", "\n     ")[:600])
    print(f"{len(results) - len(failed)} passed, {len(failed)} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
