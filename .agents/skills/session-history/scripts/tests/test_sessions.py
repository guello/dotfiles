"""Tests for sessions.py on synthetic transcripts. Run from the skill folder: python3 -I -m unittest"""

import contextlib
import io
import json
import os
import re
import sqlite3
import stat
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sessions

UUIDS = [
    "11111111-aaaa-4aaa-8aaa-000000000001",
    "22222222-bbbb-4bbb-8bbb-000000000002",
    "33333333-cccc-4ccc-8ccc-000000000003",
    "44444444-dddd-4ddd-8ddd-000000000004",
    "55555555-eeee-4eee-8eee-000000000005",
    "66666666-ffff-4fff-8fff-000000000006",
    "77777777-aaaa-4aaa-8aaa-000000000007",
]


def ts(minute, hour=10, day=2):
    return "2026-01-%02dT%02d:%02d:00.000Z" % (day, hour, minute)


def user(text, minute, **extra):
    record = {
        "type": "user",
        "uuid": "u-%s-%d" % (abs(hash(text)) % 100000, minute),
        "timestamp": ts(minute),
        "message": {"role": "user", "content": text},
    }
    record.update(extra)
    return record


def assistant(text, minute, mid=None, model="model-a", blocks=None):
    content = blocks if blocks is not None else [{"type": "text", "text": text}]
    return {
        "type": "assistant",
        "uuid": "a-%d" % minute,
        "timestamp": ts(minute),
        "message": {"id": mid or "msg-%d" % minute, "role": "assistant", "model": model, "content": content},
    }


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = os.path.realpath(self.temp.name)
        self.home = os.path.join(self.root, "home")
        self.alpha = os.path.join(self.home, "work", "alpha")
        self.beta = os.path.join(self.home, "work", "beta")
        self.nested = os.path.join(self.alpha, "vendor", "lib")
        self.sub = os.path.join(self.alpha, "sub")
        for path in (self.alpha, self.beta, self.nested, self.sub):
            os.makedirs(path)
        for repo in (self.alpha, self.beta, self.nested):
            os.makedirs(os.path.join(repo, ".git"))
        self.env = mock.patch.dict(
            os.environ,
            {
                "HOME": self.home,
                "XDG_STATE_HOME": os.path.join(self.root, "state"),
            },
        )
        self.env.start()
        self.cwd = os.getcwd()
        os.chdir(self.alpha)

    def tearDown(self):
        os.chdir(self.cwd)
        self.env.stop()
        self.temp.cleanup()

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = sessions.main(list(argv))
        self.assertNotIn("Traceback", err.getvalue())
        return code, out.getvalue(), err.getvalue()

    def claude(self, cwd, session, records, raw_tail=b""):
        folder = os.path.join(self.home, ".claude", "projects", sessions.claude_encode(cwd))
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, session + ".jsonl")
        with open(path, "wb") as handle:
            for record in records:
                record.setdefault("cwd", cwd)
                record.setdefault("sessionId", session)
                handle.write(json.dumps(record, separators=(",", ":")).encode() + b"\n")
            handle.write(raw_tail)
        return path

    def append(self, path, records, raw=b""):
        with open(path, "ab") as handle:
            handle.write(raw)
            for record in records:
                handle.write(json.dumps(record, separators=(",", ":")).encode() + b"\n")

    def pi(self, cwd, session, records):
        folder = os.path.join(
            self.home, ".pi", "agent", "sessions", "--" + re.sub(r"[/\\:]", "-", cwd.lstrip("/")) + "--"
        )
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, "2026-01-02T10-00-00-000Z_%s.jsonl" % session)
        header = {"type": "session", "version": 3, "id": session, "timestamp": ts(0), "cwd": cwd}
        with open(path, "w") as handle:
            for record in [header] + records:
                handle.write(json.dumps(record, separators=(",", ":")) + "\n")
        return path

    def codex(self, cwd, session, records, title=None, subagent=False):
        folder = os.path.join(self.home, ".codex", "sessions", "2026", "01", "02")
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, "rollout-2026-01-02T10-00-00-%s.jsonl" % session)
        meta = {"id": session, "cwd": cwd, "timestamp": ts(0), "source": "cli", "thread_source": "user"}
        if subagent:
            meta.update(source={"subagent": {"other": "x"}}, thread_source="subagent")
        with open(path, "w") as handle:
            for record in [{"timestamp": ts(0), "type": "session_meta", "payload": meta}] + records:
                handle.write(json.dumps(record, separators=(",", ":")) + "\n")
        if title:
            with open(os.path.join(self.home, ".codex", "session_index.jsonl"), "a") as handle:
                handle.write(json.dumps({"id": session, "thread_name": title, "updated_at": ts(5)}) + "\n")
        return path

    @contextlib.contextmanager
    def index_db(self):
        db = sqlite3.connect(os.path.join(self.root, "state", "session-history", "index.db"))
        try:
            yield db
            db.commit()
        finally:
            db.close()


class SearchTests(Base):
    def test_scope_current_project_and_project_flag(self):
        self.claude(self.alpha, UUIDS[0], [user("zebra plan for alpha", 1), assistant("ok", 2)])
        self.claude(self.sub, UUIDS[1], [user("zebra plan in a subfolder", 1)])
        self.claude(self.beta, UUIDS[2], [user("zebra plan for beta", 1)])
        self.claude(self.nested, UUIDS[3], [user("zebra plan in a nested repository", 1)])
        code, out, _ = self.run_cli("search", "zebra")
        self.assertEqual(code, 0)
        self.assertIn(UUIDS[0], out)
        self.assertIn(UUIDS[1], out)
        self.assertNotIn(UUIDS[2], out)
        self.assertNotIn(UUIDS[3], out)
        code, out, _ = self.run_cli("search", "zebra", "--project", self.beta)
        self.assertEqual(code, 0)
        self.assertIn(UUIDS[2], out)
        self.assertNotIn(UUIDS[0], out)

    def test_phrase_and_words(self):
        self.claude(self.alpha, UUIDS[0], [user("the blue whale swims north", 1)])
        self.claude(self.alpha, UUIDS[1], [user("a whale that is blue", 1)])
        _, out, _ = self.run_cli("search", "blue whale")
        self.assertIn(UUIDS[0], out)
        self.assertNotIn(UUIDS[1], out)
        _, out, _ = self.run_cli("search", "blue", "whale")
        self.assertIn(UUIDS[0], out)
        self.assertIn(UUIDS[1], out)
        _, out, _ = self.run_cli("search", '"blue whale" north')
        self.assertIn(UUIDS[0], out)
        self.assertNotIn(UUIDS[1], out)

    def test_fts_syntax_characters(self):
        self.claude(self.alpha, UUIDS[0], [user("parser AND lexer notes", 1)])
        for query in ('parser" AND (lexer* OR -x) NEAR/2 ^col: {a b}', "parser:", '"unbalanced'):
            code, _, err = self.run_cli("search", query)
            self.assertIn(code, (0, 2), query)
            self.assertNotIn("fts5", err.lower())
        code, out, _ = self.run_cli("search", "(parser)", "lexer*")
        self.assertEqual(code, 0)
        self.assertIn(UUIDS[0], out)
        code, _, err = self.run_cli("search", "*")
        self.assertEqual(code, 2)
        self.assertIn("no searchable words", err)

    def test_output_shape_and_limit(self):
        for index in range(3):
            self.claude(
                self.alpha,
                UUIDS[index],
                [
                    user("kiwi number %d %s" % (index, "filler " * 60), 1),
                    {"type": "custom-title", "customTitle": "kiwi-%d" % index},
                ],
            )
        _, out, _ = self.run_cli("search", "kiwi", "--limit", "2")
        lines = out.splitlines()
        self.assertRegex(lines[0], r"^2026-01-0\d claude kiwi-\d  \[read [0-9a-f-]{36}\]$")
        self.assertTrue(lines[1].startswith("  user "))
        self.assertLessEqual(len(lines[1]), 200)
        self.assertIn("1 more sessions match", out)

    def test_harness_filter_and_other_harnesses(self):
        self.pi(
            self.alpha,
            UUIDS[0],
            [
                {"type": "session_info", "id": "i1", "timestamp": ts(1), "name": "pi-mango"},
                {
                    "type": "message",
                    "id": "m1",
                    "timestamp": ts(2),
                    "message": {"role": "user", "content": [{"type": "text", "text": "mango from pi"}]},
                },
                {
                    "type": "message",
                    "id": "m2",
                    "timestamp": ts(3),
                    "message": {"role": "toolResult", "content": [{"type": "text", "text": "mango tool output"}]},
                },
            ],
        )
        self.codex(
            self.alpha,
            UUIDS[1],
            [
                {
                    "timestamp": ts(2),
                    "type": "event_msg",
                    "payload": {"type": "user_message", "message": "mango from codex"},
                },
                {
                    "timestamp": ts(3),
                    "type": "response_item",
                    "payload": {"type": "function_call_output", "output": "mango output"},
                },
            ],
            title="codex mango",
        )
        self.codex(
            self.alpha,
            UUIDS[2],
            [
                {
                    "timestamp": ts(2),
                    "type": "event_msg",
                    "payload": {"type": "user_message", "message": "mango from a subagent"},
                },
            ],
            subagent=True,
        )
        _, out, _ = self.run_cli("search", "mango")
        self.assertIn("pi pi-mango", out)
        self.assertIn("codex codex mango", out)
        self.assertNotIn(UUIDS[2], out)
        self.assertNotIn("tool output", out)
        self.assertNotIn("mango output", out)
        _, out, _ = self.run_cli("search", "mango", "--harness", "codex")
        self.assertIn(UUIDS[1], out)
        self.assertNotIn(UUIDS[0], out)

    def test_since(self):
        path = self.claude(self.alpha, UUIDS[0], [user("lemon early", 1), user("lemon late", 1)])
        with open(path) as handle:
            lines = handle.read().splitlines()
        later = json.loads(lines[1])
        later["timestamp"] = "2026-03-01T10:00:00.000Z"
        with open(path, "w") as handle:
            handle.write(lines[0] + "\n" + json.dumps(later) + "\n")
        _, out, _ = self.run_cli("search", "lemon", "--since", "2026-02-01")
        self.assertIn("lemon late", out)
        self.assertNotIn("lemon early", out)
        code, _, err = self.run_cli("search", "lemon", "--since", "yesterday")
        self.assertEqual(code, 2)
        self.assertIn("YYYY-MM-DD", err)


class IndexTests(Base):
    def test_incremental_append(self):
        path = self.claude(self.alpha, UUIDS[0], [user("first apricot", 1), assistant("noted", 2)])
        self.run_cli("search", "apricot")
        self.append(path, [user("second papaya", 3)])
        _, out, _ = self.run_cli("search", "papaya")
        self.assertIn("second papaya", out)
        _, out, _ = self.run_cli("list")
        self.assertRegex(out, r"claude\s+3\s+")
        with self.index_db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM messages").fetchone()[0], 3)

    def test_truncated_last_line(self):
        partial = json.dumps(user("pending guava", 5)).encode()
        path = self.claude(self.alpha, UUIDS[0], [user("complete fig", 1)], raw_tail=partial[:30])
        code, out, _ = self.run_cli("search", "fig")
        self.assertEqual(code, 0)
        self.assertIn("complete fig", out)
        self.append(path, [], raw=partial[30:] + b"\n")
        _, out, _ = self.run_cli("search", "guava")
        self.assertIn("pending guava", out)
        code, out, _ = self.run_cli("read", UUIDS[0])
        self.assertEqual(code, 0)

    def test_shrunk_or_rewritten_file(self):
        path = self.claude(self.alpha, UUIDS[0], [user("old cherry " + "x" * 2000, 1), user("more cherry", 2)])
        self.run_cli("search", "cherry")
        self.claude(self.alpha, UUIDS[0], [user("new plum", 1)])
        _, out, _ = self.run_cli("search", "cherry")
        self.assertIn("No matches", out)
        _, out, _ = self.run_cli("search", "plum")
        self.assertIn("new plum", out)
        self.assertTrue(os.path.exists(path))

    def test_same_size_rewrite_with_new_head(self):
        path = self.claude(self.alpha, UUIDS[0], [user("alpha melon", 1)])
        self.run_cli("search", "melon")
        with open(path, "rb") as handle:
            data = handle.read()
        with open(path, "wb") as handle:
            handle.write(data.replace(b"alpha melon", b"gamma lemon"))
        os.utime(path, ns=(1, 1))
        _, out, _ = self.run_cli("search", "gamma")
        self.assertIn("gamma lemon", out)
        _, out, _ = self.run_cli("search", "melon")
        self.assertIn("No matches", out)

    def test_deleted_file(self):
        path = self.claude(self.alpha, UUIDS[0], [user("doomed quince", 1)])
        self.run_cli("search", "quince")
        os.remove(path)
        _, out, _ = self.run_cli("search", "quince")
        self.assertIn("No matches", out)
        with self.index_db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM files").fetchone()[0], 0)
            self.assertEqual(db.execute("SELECT count(*) FROM messages").fetchone()[0], 0)

    def test_dedup_records_sharing_message_id(self):
        self.claude(
            self.alpha,
            UUIDS[0],
            [
                user("question", 1),
                assistant("", 2, mid="msg-x", blocks=[{"type": "thinking", "thinking": "hmm"}]),
                assistant("", 2, mid="msg-x", blocks=[{"type": "text", "text": "durian answer"}]),
                assistant("", 2, mid="msg-x", blocks=[{"type": "text", "text": "durian answer"}]),
                assistant(
                    "",
                    3,
                    mid="msg-x",
                    blocks=[
                        {
                            "type": "tool_use",
                            "id": "toolu_1",
                            "name": "Bash",
                            "input": {"command": "ls -la", "description": "List files"},
                        }
                    ],
                ),
            ],
        )
        self.run_cli("search", "durian")
        with self.index_db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM messages WHERE role = 'assistant'").fetchone()[0], 1)
        _, out, _ = self.run_cli("read", UUIDS[0], "--grep", "durian|List", "--context", "0")
        self.assertEqual(out.count("durian answer"), 1)
        self.assertIn("[Bash] List files", out)

    def test_typed_prompt_rule(self):
        self.claude(
            self.alpha,
            UUIDS[0],
            [
                user("<system-reminder>injected apple</system-reminder>", 1),
                user("<task-notification>apple done</task-notification>", 2, origin={"kind": "task-notification"}),
                user("Base directory apple skill", 3, isMeta=True),
                user("[Request interrupted by user]", 4),
                user(
                    "<command-name>/deploy</command-name>\n<command-message>deploy</command-message>\n<command-args>apple now</command-args>",
                    5,
                ),
                user("<local-command-stdout>apple output</local-command-stdout>", 6),
                {
                    "type": "user",
                    "uuid": "tr",
                    "timestamp": ts(7),
                    "message": {
                        "role": "user",
                        "content": [
                            {"type": "tool_result", "tool_use_id": "t", "content": "apple tool result"},
                            {"type": "text", "text": "apple beside a result"},
                        ],
                    },
                },
                user("real apple prompt <system-reminder>noise</system-reminder>", 8, origin={"kind": "human"}),
                user("sidechain apple", 9, isSidechain=True),
            ],
        )
        _, out, _ = self.run_cli("read", UUIDS[0], "--full")
        self.assertIn("User: /deploy apple now", out)
        self.assertIn("User: real apple prompt", out)
        for noise in (
            "injected apple",
            "apple done",
            "Base directory",
            "Request interrupted",
            "apple output",
            "apple tool result",
            "apple beside",
            "noise",
            "sidechain apple",
        ):
            self.assertNotIn(noise, out)

    def test_subagent_folder_skipped(self):
        self.claude(self.alpha, UUIDS[0], [user("parent banana", 1)])
        folder = os.path.join(
            self.home, ".claude", "projects", sessions.claude_encode(self.alpha), UUIDS[0], "subagents"
        )
        os.makedirs(folder)
        with open(os.path.join(folder, "agent-1.jsonl"), "w") as handle:
            handle.write(json.dumps(user("child banana", 1, cwd=self.alpha)) + "\n")
        _, out, _ = self.run_cli("search", "banana")
        self.assertIn("parent banana", out)
        self.assertNotIn("child banana", out)

    def test_locked_database(self):
        self.claude(self.alpha, UUIDS[0], [user("first walnut", 1)])
        self.run_cli("search", "walnut")
        self.claude(self.alpha, UUIDS[1], [user("second walnut", 1)])
        holder = sqlite3.connect(os.path.join(self.root, "state", "session-history", "index.db"), isolation_level=None)
        holder.execute("BEGIN IMMEDIATE")
        try:
            with mock.patch.object(sessions, "BUSY_SECONDS", 0.1):
                code, out, err = self.run_cli("search", "walnut")
        finally:
            holder.execute("ROLLBACK")
            holder.close()
        self.assertEqual(code, 1)
        self.assertIn("busy", err)
        code, out, _ = self.run_cli("search", "walnut")
        self.assertEqual(code, 0)
        self.assertIn("second walnut", out)

    def test_permissions_and_schema_rebuild(self):
        self.claude(self.alpha, UUIDS[0], [user("pecan", 1)])
        self.run_cli("search", "pecan")
        folder = os.path.join(self.root, "state", "session-history")
        self.assertEqual(stat.S_IMODE(os.stat(folder).st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(os.stat(os.path.join(folder, "index.db")).st_mode), 0o600)
        with self.index_db() as db:
            db.execute("UPDATE meta SET value = 'old' WHERE key = 'schema'")
        _, out, _ = self.run_cli("search", "pecan")
        self.assertIn("pecan", out)
        with self.index_db() as db:
            self.assertEqual(db.execute("SELECT value FROM meta").fetchone()[0], sessions.SCHEMA)


class ReadTests(Base):
    def test_duplicate_titles_exit_3(self):
        for index in (0, 1):
            self.claude(
                self.alpha if index else self.beta,
                UUIDS[index],
                [user("hello", 1), {"type": "custom-title", "customTitle": "shared-name"}],
            )
        code, out, err = self.run_cli("read", "shared-name")
        self.assertEqual(code, 3)
        self.assertEqual(len(out.splitlines()), 2)
        self.assertIn(UUIDS[0], out)
        self.assertIn(UUIDS[1], out)
        self.assertNotIn("hello", out)
        self.assertIn("Ask the user", err)

    def test_id_prefix_and_free_form_title(self):
        self.claude(
            self.beta, UUIDS[0], [user("hello prefix", 1), {"type": "custom-title", "customTitle": "Éclair Free Title"}]
        )
        self.claude(self.beta, "11111111-aaaa-4aaa-8aaa-999999999999", [user("other", 1)])
        code, out, _ = self.run_cli("read", UUIDS[0][:26])
        self.assertEqual(code, 0)
        self.assertIn("ID: " + UUIDS[0], out)
        with self.index_db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM messages").fetchone()[0], 0)
        code, out, _ = self.run_cli("read", "11111111")
        self.assertEqual(code, 3)
        code, out, _ = self.run_cli("read", "éclair free title")
        self.assertEqual(code, 0)
        self.assertIn("Session: Éclair Free Title", out)
        self.assertIn("Directory: " + self.beta, out)
        code, _, err = self.run_cli("read", "no-such-session")
        self.assertEqual(code, 1)
        self.assertIn("no session", err)

    def test_titles_from_sidecar_codex_pi(self):
        path = self.claude(self.beta, UUIDS[0], [user("sidecar", 1), {"type": "custom-title", "customTitle": "older"}])
        os.makedirs(path[:-6])
        with open(os.path.join(path[:-6], "custom-title.json"), "w") as handle:
            json.dump({"customTitle": "sidecar-name", "by": "user", "at": ts(2)}, handle)
        self.codex(
            self.beta,
            UUIDS[1],
            [{"timestamp": ts(1), "type": "event_msg", "payload": {"type": "user_message", "message": "hi"}}],
            title="Codex Thread",
        )
        self.pi(self.beta, UUIDS[2], [{"type": "session_info", "id": "i", "timestamp": ts(1), "name": "pi-named"}])
        for title, harness in (("sidecar-name", "claude"), ("Codex Thread", "codex"), ("pi-named", "pi")):
            code, out, _ = self.run_cli("read", title)
            self.assertEqual(code, 0, title)
            self.assertIn("Harness: " + harness, out)

    def test_deleted_session_from_name_session(self):
        folder = os.path.join(self.root, "state", "name-session")
        os.makedirs(folder)
        with open(os.path.join(folder, "index.tsv"), "w") as handle:
            handle.write("title\tsession\tharness\tdate\ttranscript\n")
            handle.write(
                "gone-session\t%s\tclaude\t2026-01-05T09:00:00Z\t%s\n"
                % (UUIDS[5], os.path.join(self.home, "missing.jsonl"))
            )
        code, out, err = self.run_cli("read", "gone-session")
        self.assertEqual(code, 1)
        self.assertIn('"gone-session" from 2026-01-0', err)
        self.assertIn("deleted", err)

    def test_resume_with_compaction(self):
        summary = "This session is being continued from a previous conversation that ran out of context. Summary: built the parser."
        self.claude(
            self.alpha,
            UUIDS[0],
            [
                user("early prompt before compaction", 1),
                assistant("early reply", 2),
                user(summary, 3, isCompactSummary=True),
                assistant("continuing after summary", 4),
                user("later prompt one", 5),
                assistant("thinking aloud", 6),
                assistant("final reply one", 7),
                user("later prompt two", 8),
                assistant("final reply two", 9),
                assistant(
                    "",
                    10,
                    blocks=[
                        {
                            "type": "tool_use",
                            "id": "t9",
                            "name": "Edit",
                            "input": {"file_path": "src/app.py", "old_string": "a", "new_string": "b"},
                        }
                    ],
                ),
                {"type": "custom-title", "customTitle": "compact-demo"},
            ],
        )
        code, out, _ = self.run_cli("read", "compact-demo")
        self.assertEqual(code, 0)
        self.assertIn("## Compaction summary", out)
        self.assertIn("built the parser", out)
        self.assertNotIn("early prompt before compaction", out)
        self.assertIn("Continued after the compaction", out)
        self.assertIn("User: later prompt one", out)
        self.assertIn("Assistant: final reply one", out)
        self.assertNotIn("thinking aloud", out)
        self.assertIn("User: later prompt two", out)
        self.assertIn("[Edit] src/app.py", out)
        self.assertIn("Models: model-a", out)
        self.assertNotIn("left out", out)

    def test_resume_without_compaction_and_cap(self):
        records = [user("first prompt about the goal " + "g" * 500, 0)]
        for turn in range(1, 41):
            records += [
                user("prompt %d %s" % (turn, "p" * 400), turn % 60),
                assistant("reply %d %s" % (turn, "r" * 400), turn % 60),
            ]
        self.claude(self.alpha, UUIDS[0], records)
        code, out, _ = self.run_cli("read", UUIDS[0])
        self.assertEqual(code, 0)
        self.assertLess(len(out), sessions.CAP + 500)
        self.assertIn("## First prompt", out)
        self.assertIn("first prompt about the goal", out)
        self.assertIn("reply 40", out)
        self.assertNotIn("prompt 2 ", out)
        self.assertRegex(out, r"\[\d+ earlier turns left out\. Run read %s --full" % UUIDS[0])
        _, full, _ = self.run_cli("read", UUIDS[0], "--full")
        self.assertIn("prompt 2 ", full)
        self.assertGreater(len(full), sessions.CAP * 2)

    def test_grep_with_context(self):
        records = []
        for turn in range(1, 8):
            records += [user("ask %d" % turn, turn * 2), assistant("answer %d" % turn, turn * 2 + 1)]
        records[6]["message"]["content"] = "ask 4 mentions the needle"
        self.claude(self.alpha, UUIDS[0], records)
        _, out, _ = self.run_cli("read", UUIDS[0], "--grep", "needle")
        self.assertIn("ask 4 mentions the needle", out)
        self.assertIn("answer 3", out)
        self.assertIn("answer 4", out)
        self.assertNotIn("ask 3", out)
        _, out, _ = self.run_cli("read", UUIDS[0], "--grep", "needle", "--context", "0")
        self.assertNotIn("answer 3", out)
        _, out, _ = self.run_cli("read", UUIDS[0], "--grep", "(?i)NEEDLE", "--context", "2")
        self.assertIn("ask 3", out)
        code, _, err = self.run_cli("read", UUIDS[0], "--grep", "(")
        self.assertEqual(code, 2)
        code, _, err = self.run_cli("read", UUIDS[0], "--context", "2")
        self.assertEqual(code, 2)

    def test_grep_cap(self):
        records = [user("hay %d %s" % (turn, "z" * 1500), turn) for turn in range(1, 30)]
        self.claude(self.alpha, UUIDS[0], records)
        _, out, _ = self.run_cli("read", UUIDS[0], "--grep", "hay")
        self.assertLess(len(out), sessions.CAP + 2500)
        self.assertRegex(out, r"\d+ matching messages left out\. Run with --full")
        _, full, _ = self.run_cli("read", UUIDS[0], "--grep", "hay", "--full")
        self.assertIn("hay 29", full)

    def test_read_other_harnesses(self):
        self.pi(
            self.beta,
            UUIDS[0],
            [
                {
                    "type": "message",
                    "id": "m1",
                    "timestamp": ts(1),
                    "message": {"role": "user", "content": "pi prompt"},
                },
                {
                    "type": "message",
                    "id": "m2",
                    "timestamp": ts(2),
                    "message": {
                        "role": "assistant",
                        "model": "pi-model",
                        "content": [
                            {"type": "text", "text": "pi reply"},
                            {"type": "toolCall", "id": "c1", "name": "bash", "arguments": {"command": "make test"}},
                        ],
                    },
                },
                {
                    "type": "compaction",
                    "id": "c",
                    "timestamp": ts(3),
                    "summary": "pi summary text",
                    "firstKeptEntryId": "m2",
                },
                {"type": "message", "id": "m3", "timestamp": ts(4), "message": {"role": "user", "content": "pi after"}},
                {"type": "future_kind", "id": "z"},
            ],
        )
        code, out, _ = self.run_cli("read", UUIDS[0])
        self.assertEqual(code, 0)
        self.assertIn("pi summary text", out)
        self.assertIn("User: pi after", out)
        self.assertIn("Models: pi-model", out)
        self.codex(
            self.beta,
            UUIDS[1],
            [
                {"timestamp": ts(1), "type": "turn_context", "payload": {"model": "codex-model", "cwd": self.beta}},
                {
                    "timestamp": ts(1),
                    "type": "event_msg",
                    "payload": {"type": "user_message", "message": "codex prompt"},
                },
                {
                    "timestamp": ts(2),
                    "type": "response_item",
                    "payload": {
                        "type": "message",
                        "role": "user",
                        "content": [{"type": "input_text", "text": "<environment_context>x</environment_context>"}],
                    },
                },
                {
                    "timestamp": ts(2),
                    "type": "response_item",
                    "payload": {
                        "type": "function_call",
                        "name": "shell",
                        "call_id": "c1",
                        "arguments": json.dumps({"command": ["bash", "-lc", "git status"]}),
                    },
                },
                {
                    "timestamp": ts(3),
                    "type": "response_item",
                    "payload": {
                        "type": "message",
                        "role": "assistant",
                        "id": "r1",
                        "content": [{"type": "output_text", "text": "codex reply"}],
                    },
                },
            ],
        )
        code, out, _ = self.run_cli("read", UUIDS[1])
        self.assertIn("User: codex prompt", out)
        self.assertIn("Assistant: codex reply", out)
        self.assertNotIn("environment_context", out)
        _, out, _ = self.run_cli("read", UUIDS[1], "--grep", "shell")
        self.assertIn("[shell] bash -lc git status", out)

    def test_garbage_lines(self):
        path = self.claude(self.alpha, UUIDS[0], [user("valid peach", 1)])
        self.append(
            path,
            [],
            raw=b'not json\n[1,2]\n{"type":"user","message":7}\n\xff\xfe\n{"type":"assistant","message":{"content":"plain peach"}}\n',
        )
        code, out, _ = self.run_cli("search", "peach")
        self.assertEqual(code, 0)
        self.assertIn("valid peach", out)
        code, out, _ = self.run_cli("read", UUIDS[0])
        self.assertEqual(code, 0)


if __name__ == "__main__":
    unittest.main()
