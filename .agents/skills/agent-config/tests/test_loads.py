import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "loads.py"
CONTEXT = "## Context\n\n### Memory Files\n\n| Type | Path | Tokens |\n|---|---|---|\n| Project | /repo/AGENTS.md | 23 |\n\n### Skills\n\n| Skill | Source | Tokens |\n|---|---|---|\n| release | Project | 40 |\n"


class Loads(unittest.TestCase):
    def test_each_tool_reports_and_a_failure_is_not_a_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            (root / "AGENTS.md").write_text("# Demo rule\n", encoding="utf-8")
            prompt = json.dumps(
                [{"role": "user", "content": [{"text": "# Demo rule\n- release: Notes. (file: r0/release/SKILL.md)"}]}]
            )
            answers = {"claude": json.dumps({"type": "result", "result": CONTEXT}), "codex": prompt, "pi": None}
            guard = {"claude": '[ -z "$CLAUDE_CODE_SAFE_MODE$CLAUDE_CODE_DISABLE_CLAUDE_MDS" ] || exit 1\n'}
            for name, answer in answers.items():
                stub = root / "bin" / name
                stub.parent.mkdir(exist_ok=True)
                stub.write_text(
                    "#!/bin/sh\necho 'no login' >&2\nexit 1\n"
                    if answer is None
                    else f"#!/bin/sh\n{guard.get(name, '')}cat <<'EOF'\n{answer}\nEOF\n",
                    encoding="utf-8",
                )
                stub.chmod(0o755)
            env = {
                **os.environ,
                "PATH": f"{root / 'bin'}{os.pathsep}/usr/bin:/bin",
                "CODEX_HOME": str(root / "none"),
                "CLAUDE_CODE_SAFE_MODE": "1",
                "CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1",
            }
            result = subprocess.run(
                [sys.executable, str(SCRIPT), str(root), "--json"], capture_output=True, text=True, env=env
            )
            report = json.loads(result.stdout)
        self.assertEqual(report["claude-code"], {"files": [["/repo/AGENTS.md", "23"]], "skills": ["release"]})
        self.assertEqual([Path(path).name for path, _ in report["codex"]["files"]], ["AGENTS.md"])
        self.assertEqual(report["codex"]["skills"], ["release"])
        self.assertEqual(report["pi"], {"error": "no login"})

    def test_a_broken_command_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            stub = Path(tmp) / "claude"
            stub.write_text("not a program\n", encoding="utf-8")
            stub.chmod(0o755)
            result = subprocess.run(
                [sys.executable, str(SCRIPT), tmp, "--json"],
                capture_output=True,
                text=True,
                env={**os.environ, "PATH": tmp},
            )
        self.assertIn("error", json.loads(result.stdout)["claude-code"])


if __name__ == "__main__":
    unittest.main()
