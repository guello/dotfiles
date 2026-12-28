import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "count_tokens.py"
LINE = "- Run the check before each release of the tool.\n"


def run(role, lines, *flags):
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / "doc.md"
        sections = "".join("## Part %d\n\n%s\n" % (i, LINE * 8) for i in range(lines // 8))
        file.write_text("# Doc\n\n" + sections, encoding="utf-8")
        return subprocess.run(
            [sys.executable, str(SCRIPT), str(file), "--role", role, "--hook", *flags], capture_output=True, text=True
        )


class Budgets(unittest.TestCase):
    def test_global_under_target_is_silent(self):
        result = run("global", 64)
        self.assertEqual((result.returncode, result.stdout), (0, ""))

    def test_global_near_cap_reports(self):
        result = run("global", 120)
        self.assertEqual(result.returncode, 0)
        self.assertIn("target:", result.stdout)

    def test_global_over_cap_fails(self):
        result = run("global", 136)
        self.assertEqual(result.returncode, 1)
        self.assertIn("cap:", result.stdout)

    def test_reference_over_cap_only_reports(self):
        result = run("reference", 800)
        self.assertEqual(result.returncode, 0)
        self.assertIn(">9200", result.stdout)
        self.assertNotIn("cap:", result.stdout)


if __name__ == "__main__":
    unittest.main()
