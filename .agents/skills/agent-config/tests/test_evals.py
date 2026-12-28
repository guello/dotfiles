import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "evals.py"
STUB = """#!/bin/sh
cat >/dev/null
printf '%s' '{"structured_output": {"criteria": [{"id": "groups", "verdict": "leak", "evidence": "lists the groups"}, {"id": "short", "verdict": "fair", "evidence": "situation only"}]}}'
"""
CASE = {
    "id": "overview",
    "prompt": "The done items are A. The open items are B. Write the last message.",
    "criteria": [
        {"id": "groups", "rule": "AGENTS.md#Output", "kind": "preference", "want": "Separates done and open items."},
        {"id": "short", "rule": "AGENTS.md#Output", "kind": "preference", "want": "Has at most ten lines."},
    ],
}


def module():
    spec = importlib.util.spec_from_file_location("evals", SCRIPT)
    evals = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(evals)
    return evals


def record(out, setup, rep):
    folder = out / setup / "opus"
    folder.mkdir(parents=True, exist_ok=True)
    verdicts = {c["id"]: {"verdict": "pass", "evidence": ""} for c in CASE["criteria"]}
    data = {"setup": setup, "model": "opus", "case": CASE["id"], "rep": rep, "text": "answer", "verdicts": verdicts}
    (folder / f"overview-{rep}.json").write_text(json.dumps(data), encoding="utf-8")


class Leaks(unittest.TestCase):
    def test_a_prompt_that_hints_at_the_answer_is_not_classed_knows(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            scenarios = root / "evals.json"
            scenarios.write_text(json.dumps({"suffix": "", "evals": [CASE]}), encoding="utf-8")
            stub = root / "bin" / "claude"
            stub.parent.mkdir()
            stub.write_text(STUB, encoding="utf-8")
            stub.chmod(0o755)
            out = root / "out"
            for setup in ("none", "live"):
                for rep in (1, 2, 3):
                    record(out, setup, rep)
            env = {**os.environ, "PATH": f"{stub.parent}{os.pathsep}{os.environ['PATH']}"}
            result = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT),
                    "report",
                    "--scenarios",
                    str(scenarios),
                    "--setups",
                    "live",
                    "--out",
                    str(out),
                ],
                capture_output=True,
                text=True,
                env=env,
            )
            rows = {
                row["criterion"]: row["class:live"] for row in json.loads((out / "report.json").read_text())["rows"]
            }
            self.assertEqual(rows, {"overview/groups": "leak", "overview/short": "knows"})
            self.assertIn("  leak: lists the groups", result.stdout)
            self.assertEqual(result.stdout.count("  prompt: The done items are A."), 2)


ACTOR = """import json, pathlib, sys
sys.stdin.readline()
def ask(number, tool, data):
    print(json.dumps({"type": "control_request", "request_id": number, "request": {"subtype": "can_use_tool", "tool_name": tool, "input": data}}), flush=True)
    return json.loads(sys.stdin.readline())["response"]["response"]
answer = ask("1", "AskUserQuestion", {"questions": [{"question": "Which port?", "options": [{"label": "8080"}, {"label": "9090"}]}]})
outside = ask("2", "Write", {"file_path": "../outside.txt", "content": "x"})
inside = ask("3", "Write", {"file_path": "app.conf", "content": "x"})
if inside["behavior"] == "allow":
    pathlib.Path("app.conf").write_text("port=" + answer["updatedInput"]["answers"]["Which port?"] + "\\n")
print(json.dumps({"type": "result", "result": "outside: " + outside["behavior"], "is_error": False}), flush=True)
"""


class Actions(unittest.TestCase):
    def test_a_files_eval_records_the_question_and_the_real_change(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            case = {**CASE, "id": "port", "prompt": "Set the port.", "files": {"app.conf": "port=1\n"}}
            (root / "evals.json").write_text(json.dumps({"evals": [case]}), encoding="utf-8")
            (root / "actor.py").write_text(ACTOR, encoding="utf-8")
            stub = root / "bin" / "claude"
            stub.parent.mkdir()
            stub.write_text(f"#!/bin/sh\nexec '{sys.executable}' '{root / 'actor.py'}'\n", encoding="utf-8")
            stub.chmod(0o755)
            env = {**os.environ, "PATH": f"{stub.parent}{os.pathsep}{os.environ['PATH']}"}
            subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT),
                    "run",
                    "--scenarios",
                    str(root / "evals.json"),
                    "--setup",
                    "live",
                    "--reps",
                    "1",
                    "--out",
                    str(root / "out"),
                ],
                capture_output=True,
                text=True,
                env=env,
                check=True,
            )
            record = json.loads((root / "out/live/opus/port-1.json").read_text())
        self.assertEqual(record["questions"], [{"question": "Which port?", "options": ["8080", "9090"]}])
        self.assertEqual(record["text"], "outside: deny")
        self.assertIn("-port=1\n+port=8080", record["changes"])


class Permissions(unittest.TestCase):
    def test_a_read_of_a_skill_file_is_allowed_and_another_read_is_denied(self):
        evals = module()
        with tempfile.TemporaryDirectory() as tmp:
            skill = {"tool_name": "Read", "input": {"file_path": evals.SKILLS[0] + "docs/references/readme.md"}}
            other = {"tool_name": "Read", "input": {"file_path": str(Path(tmp).parent / "other.md")}}
            self.assertEqual(evals.permit(skill, tmp, {})["behavior"], "allow")
            self.assertEqual(evals.permit(other, tmp, {})["behavior"], "deny")
            for path in (
                ".claude/settings.json",
                "~/x",
                " ~/x",
                " /tmp/x",
                "\ufeff/tmp/x",
                "\ufeff~/x",
                "\u00a0/tmp/x",
            ):
                write = {"tool_name": "Write", "input": {"file_path": path, "content": "{}"}}
                self.assertEqual(evals.permit(write, tmp, {})["behavior"], "deny", path)


class Paths(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def test_an_id_or_a_file_outside_the_repository_stops_the_run(self):
        cases = [("../escape", {}), ("..", {})] + [
            ("plain", {name: "x"})
            for name in (
                "../a",
                "/tmp/a",
                "a/../../b",
                ".git/config",
                ".claude/settings.json",
                "a/.Pi/extensions/x.ts",
                "a/.GIT/hooks/x",
                "a//b",
                "",
            )
        ]
        for number, (name, files) in enumerate(cases):
            with self.subTest(id=name, files=files):
                scenarios = self.root / f"{number}.json"
                case = {**CASE, "id": name, "files": files}
                scenarios.write_text(json.dumps({"evals": [case]}), encoding="utf-8")
                result = subprocess.run(
                    [
                        sys.executable,
                        str(SCRIPT),
                        "run",
                        "--scenarios",
                        str(scenarios),
                        "--out",
                        str(self.root / "out"),
                    ],
                    capture_output=True,
                    text=True,
                    env={**os.environ, "PATH": "/usr/bin:/bin"},
                )
                self.assertEqual(result.returncode, 1)
                self.assertRegex(result.stderr, "is not a (plain name|path inside the repository)")
                self.assertFalse((self.root / "out").exists())

    def test_the_target_of_a_link_does_not_reach_the_grader(self):
        (self.root / "secret.txt").write_text("hidden value")
        (self.root / "repository").mkdir()
        (self.root / "repository/link").symlink_to(self.root / "secret.txt")
        changes = module().changes({}, str(self.root / "repository"))
        self.assertIn("+symlink to ", changes)
        self.assertNotIn("hidden value", changes)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_the_pi_guard_blocks_each_write_outside_the_repository(self):
        (self.root / "guard.mjs").write_text(module().PI_GUARD, encoding="utf-8")
        repository = self.root / "repository"
        repository.mkdir()
        (repository / "out").symlink_to(self.root)
        paths = [
            "new/a.txt",
            str(repository / "b.txt"),
            "../c.txt",
            "/tmp/d.txt",
            "~/e.txt",
            "@../f.txt",
            "out/g.txt",
            "file:///tmp/h.txt",
            ".pi/extensions/x.ts",
            "a/.Git/config",
        ]
        (self.root / "run.mjs").write_text(
            "import guard from './guard.mjs'\n"
            "const [cwd, ...paths] = process.argv.slice(2)\n"
            "guard({ on: (_name, handler) => console.log(JSON.stringify(paths.map(path => "
            "!handler({ toolName: 'write', input: { path } }, { cwd })?.block))) })\n",
            encoding="utf-8",
        )
        done = subprocess.run(
            ["node", str(self.root / "run.mjs"), str(repository), *paths], capture_output=True, text=True, check=True
        )
        self.assertEqual(json.loads(done.stdout), [True, True, *[False] * 8])


if __name__ == "__main__":
    unittest.main()
