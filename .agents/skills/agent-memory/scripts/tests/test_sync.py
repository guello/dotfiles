#!/usr/bin/env python3
"""Check that sync.sh never gives the memory of a project to a clone from another host."""

import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "sync.sh"


class HostTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.store = self.home / "store"
        self.proj = self.home / "proj"
        for folder in (self.store, self.proj):
            subprocess.run(["git", "init", "-q", str(folder)], check=True)
        subprocess.run(["git", "-C", str(self.proj), "remote", "add", "origin", "x"], check=True)
        self.dest = self.store / "acme/app"
        slug = re.sub(r"[^A-Za-z0-9]", "-", str(self.proj))
        self.link = self.home / ".claude/projects" / slug / "memory"

    def run_sync(self, command, url):
        subprocess.run(["git", "-C", str(self.proj), "remote", "set-url", "origin", url], check=True)
        env = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDE", "GIT_"))}
        env |= {"HOME": str(self.home), "AGENTS_MEMORY_DIR": str(self.store)}
        args = [] if command == "start" else [str(self.proj)]
        return subprocess.run(
            ["sh", str(SCRIPT), command, *args],
            input=json.dumps({"cwd": str(self.proj)}),
            capture_output=True,
            text=True,
            env=env,
        )

    def claim(self):
        self.dest.mkdir(parents=True)
        (self.dest / "MEMORY.md").write_text("# Memory index\n")
        self.run_sync("link", "git@github.com:acme/app.git")
        self.assertEqual((self.dest / ".host").read_text(), "github.com\n")
        self.assertTrue(self.link.is_symlink())

    def test_same_host_keeps_memory(self):
        self.claim()
        for url in ("https://user@GitHub.com/acme/app", "ssh://git@github.com:22/acme/app.git"):
            self.assertEqual(self.run_sync("path", url).stdout.strip(), str(self.dest), url)

    def test_other_host_gets_no_memory(self):
        self.claim()
        for url in (
            "https://evil.example/acme/app",
            "https://evil.example?@github.com/acme/app",
            "git@evil.example:acme/app.git",
            "acme/app",
        ):
            found = self.run_sync("path", url)
            self.assertEqual((found.returncode, found.stdout), (1, ""), url)
        started = self.run_sync("start", "https://evil.example/acme/app")
        self.assertIn("belongs to github.com", json.loads(started.stdout)["systemMessage"])
        self.assertFalse(self.link.is_symlink())
        self.assertTrue((self.dest / "MEMORY.md").exists())

    def test_new_project_at_same_path_takes_no_notes(self):
        self.claim()
        self.run_sync("start", "https://evil.example/mallory/tool")
        self.assertTrue((self.dest / "MEMORY.md").exists())
        self.assertFalse((self.store / "mallory/tool/MEMORY.md").exists())

    def test_refused_url_removes_link(self):
        for url in ("https://github.com/local/app", "https://evil.example?@github.com/acme/app"):
            self.run_sync("link", "git@github.com:acme/app.git")
            self.assertTrue(self.link.is_symlink())
            self.run_sync("start", url)
            self.assertFalse(self.link.is_symlink(), url)

    def test_remote_cannot_use_local_owner(self):
        self.assertEqual(self.run_sync("path", "https://github.com/local/app").returncode, 1)


if __name__ == "__main__":
    unittest.main()
