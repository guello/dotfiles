import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "check.sh"
GIT = ["git", "-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"]


def note(name, body="A fact.\n", kind="metadata:\n  type: project", extra=""):
    return f"---\nname: {name}\ndescription: {name} fact\n{extra}{kind}\n---\n{body}"


class CheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name).resolve()
        self.dir = self.root / "memory"
        self.dir.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def files(self, files):
        for name, text in files.items():
            path = self.dir / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)

    def index(self, *names, extra=""):
        lines = [f"- [{n}]({n}.md) - {n} fact" for n in names]
        (self.dir / "MEMORY.md").write_text("\n".join(lines) + "\n" + extra)

    def run_check(self, path=None):
        env = {**os.environ, "GIT_CEILING_DIRECTORIES": str(self.root.parent)}
        return subprocess.run(["sh", str(SCRIPT), str(path or self.dir)], capture_output=True, text=True, env=env)

    def git(self, *args, env=None):
        subprocess.run(
            GIT + ["-C", str(self.root), *args], check=True, capture_output=True, env={**os.environ, **(env or {})}
        )

    def test_clean_folder_passes(self):
        self.files({"a.md": note("a", "See [[b]].\n"), "b.md": note("b", kind="type: user")})
        self.index("a", "b")
        result = self.run_check()
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertTrue(result.stdout.startswith("index: "))
        self.assertIn("git: none", result.stdout)
        self.assertIn("reviewed: never", result.stdout)

    def test_index_findings(self):
        self.files({"a.md": note("a"), "extra.md": note("extra")})
        self.index("a", "gone", extra="- [Long](a.md) - " + "x" * 160 + "\n" + "word " * 700 + "\n")
        result = self.run_check()
        self.assertEqual(result.returncode, 1)
        for finding in ("cap: ", "long: line 3", "missing: line 2, gone.md", "unindexed: extra.md"):
            self.assertIn(finding, result.stdout)

    def test_frontmatter_findings(self):
        self.files(
            {
                "bare.md": "A fact.\n",
                "nodesc.md": "---\nname: nodesc\nmetadata:\n  type: user\n---\nx\n",
                "kind.md": note("kind", kind="metadata:\n  type: notes"),
            }
        )
        self.index("bare", "nodesc", "kind")
        result = self.run_check()
        self.assertEqual(result.returncode, 1)
        for finding in (
            "frontmatter: bare.md, missing",
            "frontmatter: nodesc.md, no description",
            "type: kind.md, notes",
        ):
            self.assertIn(finding, result.stdout)

    def test_merge_leftovers(self):
        self.files(
            {
                "twice.md": note("twice", "Line one here.\nLine one here.\n", extra="description: other\n"),
                "marks.md": note("marks", "<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> theirs\n"),
            }
        )
        self.index("twice", "marks")
        result = self.run_check()
        self.assertEqual(result.returncode, 1)
        for finding in ("key: twice.md, description", "repeat: twice.md, line 9", "conflict: marks.md, line 7"):
            self.assertIn(finding, result.stdout)

    def test_clash_link_and_duplicate(self):
        self.files(
            {
                "a.md": note("a", "See [[nowhere|alias]].\n"),
                "a.local.md": note("a2"),
                "b.md": note("b"),
                "c.md": note("b"),
            }
        )
        self.index("a", "a.local", "b", "c")
        result = self.run_check()
        self.assertEqual(result.returncode, 1)
        for finding in ("clash: a.local.md", "link: a.md, [[nowhere|alias]]", "same: c.md, b.md"):
            self.assertIn(finding, result.stdout)

    def test_store_reports_head_uncommitted_and_age(self):
        self.files({"old.md": note("old"), "gone.md": note("gone")})
        self.index("old", "new")
        self.git("init", "-q")
        self.git("add", "-A")
        self.git("commit", "-qm", "seed", env={"GIT_COMMITTER_DATE": "2020-01-01T00:00:00"})
        self.files({"new.md": note("new")})
        (self.dir / "gone.md").unlink()
        result = self.run_check()
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertRegex(result.stdout, rf"git: {self.root} [0-9a-f]+ memory\n")
        self.assertIn("uncommitted: new.md", result.stdout)
        self.assertRegex(result.stdout, r"old: old\.md, \d{4,} days")
        self.assertNotIn("old: new.md", result.stdout)
        self.assertNotIn("gone.md", result.stdout)

    def test_each_note_that_head_does_not_hold_is_uncommitted(self):
        self.files({"clean.md": note("clean"), "edited.md": note("edited"), ".gitignore": "ignored.md\n"})
        self.index("clean", "edited")
        self.git("init", "-q")
        self.git("add", "-A")
        self.git("commit", "-qm", "seed")
        self.files({"edited.md": note("edited", "New.\n"), "staged.md": note("staged")})
        self.git("add", "-A")
        self.files({"perch\u00e9.md": note("perch\u00e9"), "ignored.md": note("ignored")})
        result = self.run_check()
        for name in ("edited", "staged", "perch\u00e9", "ignored"):
            self.assertIn(f"uncommitted: {name}.md", result.stdout)
        self.assertNotIn("uncommitted: clean.md", result.stdout)

    def test_folder_that_its_work_tree_ignores_has_no_store(self):
        self.files({"a.md": note("a")})
        self.index("a")
        (self.root / ".gitignore").write_text("memory/\n")
        self.git("init", "-q")
        self.git("commit", "-q", "--allow-empty", "-m", "seed")
        self.assertIn("git: none", self.run_check().stdout)

    def test_bad_usage_exits_2(self):
        self.assertEqual(self.run_check(self.root / "absent").returncode, 2)


if __name__ == "__main__":
    unittest.main()
