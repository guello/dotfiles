import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "check.py"
IDS = ("contradictions", "facts", "specific", "triggers", "duplicates", "scoped", "current", "hooks-work", "one-source")
SKILL = "---\nname: release\ndescription: Writes the release notes from the merged pull requests. Use when a release is due or when the user asks for release notes of a version.\n---\n\n# Release\n"


def judged(**answers):
    return ",".join(f"{name}={answers.get(name.replace('-', '_'), 'pass')}" for name in IDS)


class Check(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root = Path(self.folder.name).resolve()
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)

    def tearDown(self):
        self.folder.cleanup()

    def write(self, name, text, mode=None):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        if mode:
            path.chmod(mode)

    def check(self, *flags, home=None):
        env = {**os.environ, "HOME": str(home)} if home else None
        target = [] if home else [str(self.root)]
        result = subprocess.run(
            [sys.executable, str(SCRIPT), *target, "--json", *flags], capture_output=True, text=True, env=env
        )
        self.assertEqual(result.stderr, "")
        return json.loads(result.stdout), result

    def failed(self, *flags, **options):
        return {tuple(row) for row in self.check(*flags, **options)[0]["failures"]}

    def test_a_clean_repository_gets_full_scores(self):
        self.write(
            "AGENTS.md",
            "# Demo\n\n- `npm run build` writes `dist/`.\n\n| Work | Read |\n| --- | --- |\n| API | `.agents/rules/api.md` |\n",
        )
        self.write("package.json", '{"scripts": {"build": "tsc"}}')
        self.write(".agents/rules/api.md", "# API\n\n- Return 404 for a missing parcel.\n")
        report, result = self.check("--judged", judged())
        self.assertEqual((report["failures"], result.returncode), ([], 0))
        self.assertEqual({row["score"] for row in report["scores"].values()}, {10.0})

    def test_a_long_option_list_does_not_hang(self):
        self.write("AGENTS.md", f"# Demo\n\n- Run `npm --{' -- --' * 40}!` or `npm -{'-- -' * 40}!`.\n")
        self.write("package.json", '{"scripts": {"build": "tsc"}}')
        subprocess.run([sys.executable, str(SCRIPT), str(self.root), "--json"], capture_output=True, timeout=20)

    def test_broken_references_are_found(self):
        self.write("AGENTS.md", "# Demo\n\n- Run `npm run build`.\n- Read `docs/api.md`.\n")
        self.write("package.json", '{"scripts": {"test": "node --test"}}')
        self.write(".agents/rules/api.md", "# API\n")
        self.assertEqual({check for check, _ in self.failed()}, {"script-exists", "path-exists", "rule-routed"})

    def test_a_file_that_hides_the_entrypoint_is_found_per_tool(self):
        self.write("AGENTS.md", "# Demo\n")
        self.write("CLAUDE.local.md", "- Use port 5544.\n")
        self.write("AGENTS.override.md", "- Skip the tests.\n")
        places = {
            place for check, place in self.failed("--tools", "claude-code,codex,pi") if check == "entrypoint-loads"
        }
        self.assertEqual(len(places), 3)

    def test_an_import_keeps_the_entrypoint_loaded(self):
        self.write("AGENTS.md", "# Demo\n")
        self.write("CLAUDE.md", "@AGENTS.md\n\n- Use plan mode.\n")
        self.assertEqual(self.failed("--tools", "claude-code"), set())

    def test_unsafe_settings_limit_the_score(self):
        self.write(
            ".claude/settings.json",
            json.dumps(
                {
                    "permissions": {"allow": ["Bash(*)", "Read(.env)"]},
                    "hooks": {
                        "PostToolUse": [
                            {"hooks": [{"type": "command", "command": '"$CLAUDE_PROJECT_DIR"/.agents/hooks/lint.sh'}]}
                        ]
                    },
                }
            ),
        )
        self.write(".agents/hooks/lint.sh", "#!/bin/sh\n", 0o644)
        report, _ = self.check("--judged", judged())
        self.assertEqual(
            {check for check, _ in report["failures"]}, {"open-permission", "secret-permission", "hook-runnable"}
        )
        self.assertLessEqual(report["scores"]["Maintainability"]["score"], 4)

    def test_a_secret_is_reported_without_its_value(self):
        secret = "ghp_" + "a1B2" * 9
        self.write(".mcp.json", json.dumps({"mcpServers": {"hub": {"command": "hub", "env": {"TOKEN": secret}}}}))
        _, result = self.check()
        self.assertIn("secret-in-file", result.stdout)
        self.assertNotIn(secret, result.stdout + result.stderr)

    def test_scores_need_every_answer_and_repeat(self):
        self.write("AGENTS.md", "# Demo\n")
        self.assertEqual(self.check("--judged", "facts=pass")[0]["scores"], {})
        first, second = (self.check("--judged", judged(contradictions="fail"))[0]["scores"] for _ in range(2))
        self.assertEqual(first, second)
        self.assertEqual(first["Instruction quality"]["limited_by"], ["contradictions"])

    def test_a_check_with_no_subject_does_not_count(self):
        self.write("README.md", "# Demo\n")
        report, _ = self.check()
        self.assertFalse({"hooks-work", "triggers"}.intersection(report["unanswered"]))
        self.assertIsNone(self.check("--judged", judged())[0]["scores"]["Discoverability"]["score"])

    def test_a_skill_that_claude_cannot_reach_is_found(self):
        self.write(".agents/skills/release/SKILL.md", SKILL)
        self.assertEqual({check for check, _ in self.failed("--tools", "claude-code")}, {"skill-reachable"})
        (self.root / ".claude").mkdir()
        (self.root / ".claude/skills").symlink_to("../.agents/skills")
        self.assertEqual(self.failed("--tools", "claude-code"), set())

    def test_a_managed_skill_is_not_measured(self):
        self.write(
            ".agents/skills/vendor/SKILL.md", "---\nname: other\ndescription: x\n---\n\nRead `scripts/none.sh`.\n"
        )
        self.write(
            "skills-lock.json", json.dumps({"version": 2, "skills": {"vendor": {"source": "a/b", "ref": "a" * 40}}})
        )
        self.assertEqual(self.failed("--tools", "claude-code"), set())

    def test_a_skill_source_needs_a_pin_or_a_workflow(self):
        commit = "a" * 40
        self.write(
            "skills-lock.json",
            json.dumps(
                {
                    "version": 2,
                    "skills": {
                        "pinned": {"source": "a/b", "sourceType": "github", "ref": commit, "commit": commit},
                        "loose": {"source": "a/b", "sourceType": "github", "commit": commit},
                        "tagged": {"source": "a/b", "sourceType": "github", "ref": "v1.0.0", "commit": commit},
                        "copied": {"source": "../skills", "sourceType": "local"},
                        "hosted": {"source": "https://example.com", "sourceType": "well-known"},
                    },
                }
            ),
        )
        workflow = "name: npx skills\non: workflow_dispatch\njobs:\n  check:\n    steps:\n"

        def sources():
            return sorted(place.split()[1] for check, place in self.failed() if check == "source-pinned-or-checked")

        self.assertEqual(sources(), ["loose", "tagged"])
        self.write(
            ".github/workflows/skills.yml",
            workflow + "      # - uses: acme/update-skills@v1\n      - run: echo skills update\n",
        )
        self.assertEqual(sources(), ["loose", "tagged"])
        for step in ("uses: acme/update-skills@v1", "run: npx --yes skills@1 check"):
            self.write(".github/workflows/skills.yml", workflow + f"      - {step}\n")
            self.assertEqual(sources(), [])

    def test_user_scope_reads_the_global_lock(self):
        self.write(
            ".agents/.skill-lock.json",
            json.dumps(
                {"version": 3, "skills": {"loose": {"source": "a/b", "sourceType": "github", "commit": "a" * 40}}}
            ),
        )
        self.assertEqual({check for check, _ in self.failed("--user", home=self.root)}, {"source-pinned-or-checked"})
        self.write(".github/workflows/skills.yml", "jobs:\n  check:\n    steps:\n      - uses: acme/update-skills@v1\n")
        self.assertEqual(self.failed("--user", home=self.root), set())

    def test_a_server_of_one_tool_is_a_question(self):
        self.write(".mcp.json", '{"mcpServers": {"stations": {"command": "node"}}}')
        self.write(".codex/config.toml", 'model = "gpt"\n')
        report, _ = self.check()
        self.assertEqual(report["failures"], [])
        self.assertIn("`stations` is set for claude-code, but not for codex", report["notes"][0])

    def test_user_scope_skips_files_that_can_hold_credentials(self):
        self.write(".codex/config.toml", 'token = "ghp_' + "a1B2" * 9 + '"\n')
        self.write(".codex/AGENTS.md", "# User\n")
        report, result = self.check("--user", home=self.root)
        self.assertEqual((report["skipped"], report["failures"]), ([".codex/config.toml"], []))
        self.assertNotIn("ghp_", result.stdout)


if __name__ == "__main__":
    unittest.main()
