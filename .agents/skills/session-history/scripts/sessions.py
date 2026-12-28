#!/usr/bin/env python3
"""Find and resume past agent sessions from Claude Code, Pi, and Codex transcripts.

Usage:
  sessions.py search <query...> [--project PATH] [--harness NAME] [--since YYYY-MM-DD] [--limit N]
  sessions.py read <title-or-id> [--grep REGEX] [--context N] [--full]
  sessions.py list [--project PATH] [--since YYYY-MM-DD] [--limit N]

Search and list stay in the Git repository of the current directory, or in --project.
Read resolves a title or id across all projects. Transcripts are read-only inputs.
The index is derived data in ${XDG_STATE_HOME:-~/.local/state}/session-history/index.db.
Standard library only. Exit codes: 0 ok, 1 not found or index error, 2 usage, 3 several sessions match.
"""

import argparse
import hashlib
import json
import os
import re
import sqlite3
import sys
import time
from datetime import datetime, timedelta, timezone

SCHEMA = "1"
CAP = 12000
ITEM_CAP = 2000
NEIGHBOR_CAP = 600
SNIPPET = 160
BUSY_SECONDS = 3.0
PROGRESS_SECONDS = 2.0
HEAD_BYTES = 1024
PEEK_HEAD = 65536
PEEK_HEAD_MAX = 4 * 1024 * 1024
PEEK_TAIL = 262144
TAIL_TOOLS = 10
HARNESSES = ("claude", "pi", "codex")
EXIT_MISSING, EXIT_USAGE, EXIT_AMBIGUOUS = 1, 2, 3
COMPACT_PREFIX = "This session is being continued from a previous conversation"
HARNESS_TAGS = (
    "system-reminder|task-notification|local-command-caveat|local-command-stdout|local-command-stderr"
    "|bash-stdout|bash-stderr|agent-message|user-prompt-submit-hook"
)
TAG_BLOCK = re.compile(r"<(%s)\b[^>]*>.*?</\1>" % HARNESS_TAGS, re.S)
COMMAND_NAME = re.compile(r"<command-name>(.*?)</command-name>", re.S)
COMMAND_ARGS = re.compile(r"<command-args>(.*?)</command-args>", re.S)
BASH_INPUT = re.compile(r"<bash-input>(.*?)</bash-input>", re.S)
BRACKET_NOTE = re.compile(r"\[[^\]\n]*\]")
TS_RE = re.compile(r"(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d+))?\s*(Z|[+-]\d\d:?\d\d)?$")
WORD = re.compile(r"[^\W_]+")
PATCH_FILE = re.compile(r"^\*\*\* (?:Add|Update|Delete) File: (.+)$", re.M)
TOOL_KEYS = (
    "description",
    "file_path",
    "notebook_path",
    "command",
    "cmd",
    "pattern",
    "path",
    "url",
    "query",
    "prompt",
    "skill",
)
DDL = (
    "CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT)",
    "CREATE TABLE files(id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, harness TEXT NOT NULL,"
    " session TEXT NOT NULL DEFAULT '', cwd TEXT, title TEXT, title_rank INTEGER NOT NULL DEFAULT 0,"
    " skip INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT -1, mtime INTEGER NOT NULL DEFAULT -1,"
    " offset INTEGER NOT NULL DEFAULT 0, istat INTEGER NOT NULL DEFAULT -1, head BLOB, started TEXT, updated TEXT, messages INTEGER NOT NULL DEFAULT 0)",
    "CREATE INDEX files_session ON files(session)",
    "CREATE INDEX files_title ON files(title)",
    "CREATE TABLE messages(id INTEGER PRIMARY KEY, file INTEGER NOT NULL, seq INTEGER NOT NULL, role TEXT NOT NULL,"
    " ts TEXT NOT NULL, text TEXT NOT NULL, key TEXT NOT NULL, UNIQUE(file, key))",
    "CREATE VIRTUAL TABLE fts USING fts5(text, content='messages', content_rowid='id', tokenize='porter unicode61')",
    "CREATE TRIGGER messages_ai AFTER INSERT ON messages BEGIN"
    " INSERT INTO fts(rowid, text) VALUES (new.id, new.text); END",
    "CREATE TRIGGER messages_ad AFTER DELETE ON messages BEGIN"
    " INSERT INTO fts(fts, rowid, text) VALUES ('delete', old.id, old.text); END",
)
FILE_COLUMNS = (
    "id, path, harness, session, cwd, title, title_rank, skip, size, mtime, offset, istat, head, started, updated,"
    " messages"
)


class Fail(Exception):
    def __init__(self, message, code=EXIT_MISSING):
        super().__init__(message)
        self.code = code


class Row(dict):
    __getattr__ = dict.get


def warn(message):
    print("session-history: " + message, file=sys.stderr)


def home(*parts):
    return os.path.join(os.path.expanduser("~"), *parts)


def xdg(name, *default):
    value = os.environ.get(name)
    return value if value and os.path.isabs(value) else home(*default)


def state_dir():
    return os.path.join(xdg("XDG_STATE_HOME", ".local", "state"), "session-history")


def name_session_path():
    return os.path.join(xdg("XDG_STATE_HOME", ".local", "state"), "name-session", "index.tsv")


def safe(text):
    try:
        text.encode("utf-8")
        return text
    except UnicodeEncodeError:
        return text.encode("utf-8", "replace").decode("utf-8")


def loads(data):
    try:
        value = json.loads(data)
    except (ValueError, RecursionError):
        return None
    return value if isinstance(value, dict) else None


def digest(text):
    return hashlib.sha1(text.encode("utf-8", "replace")).hexdigest()[:16]


def norm_ts(value):
    if isinstance(value, bool):
        return ""
    if isinstance(value, (int, float)):
        try:
            moment = datetime.fromtimestamp(value / 1000 if value > 1e11 else value, timezone.utc)
        except (OverflowError, OSError, ValueError):
            return ""
    elif isinstance(value, str):
        match = TS_RE.match(value.strip())
        if not match:
            return ""
        year, month, day, hour, minute, second, fraction, zone = match.groups()
        try:
            moment = datetime(
                int(year),
                int(month),
                int(day),
                int(hour),
                int(minute),
                int(second),
                int((fraction or "0")[:6].ljust(6, "0")),
                tzinfo=timezone.utc,
            )
        except ValueError:
            return ""
        if zone and zone != "Z":
            sign = 1 if zone[0] == "+" else -1
            digits = zone[1:].replace(":", "")
            moment -= sign * timedelta(hours=int(digits[:2]), minutes=int(digits[2:]))
    else:
        return ""
    return moment.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (moment.microsecond // 1000)


def local(ts, fmt="%Y-%m-%d %H:%M"):
    if not ts:
        return "unknown time"
    try:
        moment = datetime.strptime(ts[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc)
    except ValueError:
        return ts
    return moment.astimezone().strftime(fmt)


def mtime_ts(ns):
    if ns is None or ns < 0:
        return ""
    return norm_ts(ns / 1e9)


def since_bounds(value):
    if not value:
        return None, None
    try:
        midnight = datetime.strptime(value, "%Y-%m-%d")
    except ValueError:
        raise Fail("--since needs a date in the form YYYY-MM-DD.", EXIT_USAGE) from None
    epoch = time.mktime(midnight.timetuple())
    return norm_ts(epoch), epoch


def clip(text, limit):
    if limit <= 0 or len(text) <= limit:
        return text
    if limit < 240:
        return text[:limit] + " [... %d characters left out]" % (len(text) - limit)
    head = limit * 2 // 3
    tail = limit - head
    return "%s\n[... %d characters left out ...]\n%s" % (text[:head], len(text) - limit, text[-tail:])


def around(text, pos, limit):
    if len(text) <= limit:
        return text
    start = max(0, min(pos - limit // 3, len(text) - limit))
    end = start + limit
    lead = "[... %d characters before] " % start if start else ""
    trail = " [%d characters after ...]" % (len(text) - end) if end < len(text) else ""
    return lead + text[start:end] + trail


def user_text(content):
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return None
    texts = []
    for block in content:
        if isinstance(block, dict):
            kind = block.get("type")
            if kind == "tool_result":
                return None
            if kind in ("text", "input_text") and isinstance(block.get("text"), str):
                texts.append(block["text"])
        elif isinstance(block, str):
            texts.append(block)
    return "\n".join(texts) if texts else None


def clean_prompt(text):
    text = TAG_BLOCK.sub("", text)
    command = COMMAND_NAME.search(text)
    if command:
        args = COMMAND_ARGS.search(text)
        text = (command.group(1).strip() + " " + (args.group(1).strip() if args else "")).strip()
    else:
        bash = BASH_INPUT.search(text)
        if bash:
            text = "! " + bash.group(1).strip()
    text = text.strip()
    if not text or BRACKET_NOTE.fullmatch(text):
        return ""
    return text


def tool_line(name, args):
    if isinstance(args, str):
        parsed = loads(args)
        if parsed is not None:
            args = parsed
    detail = ""
    if isinstance(args, dict):
        values = [args.get(key) for key in TOOL_KEYS] + list(args.values())
        for value in values:
            if isinstance(value, list) and value and all(isinstance(part, str) for part in value):
                value = " ".join(value)
            if isinstance(value, str) and value.strip():
                detail = value
                break
    elif isinstance(args, str):
        detail = args
    files = PATCH_FILE.findall(detail)
    if files:
        detail = ", ".join(path.strip() for path in files)
    detail = " ".join(detail.split())[:80]
    label = name if isinstance(name, str) and name else "tool"
    return ("[%s] %s" % (label, detail)).rstrip()


def add_title(out, value, rank):
    if isinstance(value, str) and value.strip():
        out.append(("title", rank, value.strip()))


def claude_events(rec, pos, tools):
    out = []
    kind = rec.get("type")
    if kind == "custom-title":
        add_title(out, rec.get("customTitle"), 2)
        return out
    if kind == "ai-title":
        add_title(out, rec.get("aiTitle"), 1)
        return out
    if kind not in ("user", "assistant") or rec.get("isSidechain"):
        return out
    cwd = rec.get("cwd")
    if isinstance(cwd, str) and cwd:
        out.append(("cwd", cwd))
    message = rec.get("message")
    if not isinstance(message, dict):
        return out
    ts = norm_ts(rec.get("timestamp"))
    content = message.get("content")
    if kind == "user":
        origin = rec.get("origin")
        if rec.get("isMeta") or (isinstance(origin, dict) and origin.get("kind") not in (None, "human")):
            return out
        text = user_text(content)
        if text is None:
            return out
        key = rec.get("uuid") if isinstance(rec.get("uuid"), str) else "o%d" % pos
        if rec.get("isCompactSummary") or text.lstrip().startswith(COMPACT_PREFIX):
            out.append(("msg", pos, key, "summary", ts, text.strip()))
        else:
            text = clean_prompt(text)
            if text:
                out.append(("msg", pos, key, "user", ts, text))
        return out
    model = message.get("model")
    if isinstance(model, str) and model and not model.startswith("<"):
        out.append(("model", model))
    if isinstance(content, str):
        content = [{"type": "text", "text": content}]
    if not isinstance(content, list):
        return out
    mid = message.get("id") if isinstance(message.get("id"), str) else rec.get("uuid") or "o%d" % pos
    for index, block in enumerate(content):
        if not isinstance(block, dict):
            continue
        if block.get("type") == "text" and not rec.get("isApiErrorMessage"):
            text = block.get("text")
            if isinstance(text, str) and text.strip():
                out.append(("msg", pos, "%s:%s" % (mid, digest(text)), "assistant", ts, text.strip()))
        elif tools and block.get("type") == "tool_use":
            key = "t:%s" % (block.get("id") or "%s:%d" % (mid, index))
            out.append(("tool", pos, key, ts, tool_line(block.get("name"), block.get("input"))))
    return out


def pi_events(rec, pos, tools):
    out = []
    kind = rec.get("type")
    ts = norm_ts(rec.get("timestamp"))
    key = rec.get("id") if isinstance(rec.get("id"), str) else "o%d" % pos
    if kind == "session":
        if isinstance(rec.get("id"), str):
            out.append(("session", rec["id"]))
        if isinstance(rec.get("cwd"), str) and rec["cwd"]:
            out.append(("cwd", rec["cwd"]))
    elif kind == "session_info":
        add_title(out, rec.get("name"), 2)
    elif kind == "model_change":
        if isinstance(rec.get("modelId"), str) and rec["modelId"]:
            out.append(("model", rec["modelId"]))
    elif kind == "compaction":
        summary = rec.get("summary")
        if isinstance(summary, str) and summary.strip():
            out.append(("msg", pos, key, "summary", ts, summary.strip()))
    elif kind == "message":
        message = rec.get("message")
        if not isinstance(message, dict):
            return out
        role = message.get("role")
        content = message.get("content")
        if role == "user":
            text = user_text(content)
            if text and text.strip():
                out.append(("msg", pos, key, "user", ts, text.strip()))
        elif role == "assistant":
            model = message.get("model")
            if isinstance(model, str) and model:
                out.append(("model", model))
            if isinstance(content, str):
                content = [{"type": "text", "text": content}]
            if not isinstance(content, list):
                return out
            texts = [
                block["text"].strip()
                for block in content
                if isinstance(block, dict)
                and block.get("type") == "text"
                and isinstance(block.get("text"), str)
                and block["text"].strip()
            ]
            if texts:
                out.append(("msg", pos, key, "assistant", ts, "\n\n".join(texts)))
            if tools:
                for index, block in enumerate(content):
                    if isinstance(block, dict) and block.get("type") == "toolCall":
                        call = "t:%s" % (block.get("id") or "%s:%d" % (key, index))
                        out.append(("tool", pos, call, ts, tool_line(block.get("name"), block.get("arguments"))))
    return out


def codex_events(rec, pos, tools):
    out = []
    payload = rec.get("payload")
    if not isinstance(payload, dict):
        return out
    kind = rec.get("type")
    ts = norm_ts(rec.get("timestamp"))
    if kind == "session_meta":
        session = payload.get("id") or payload.get("session_id")
        if isinstance(session, str) and session:
            out.append(("session", session))
        if isinstance(payload.get("cwd"), str) and payload["cwd"]:
            out.append(("cwd", payload["cwd"]))
        source = payload.get("source")
        if payload.get("thread_source") == "subagent" or (isinstance(source, dict) and "subagent" in source):
            out.append(("skip",))
    elif kind == "turn_context":
        if isinstance(payload.get("model"), str) and payload["model"]:
            out.append(("model", payload["model"]))
    elif kind == "event_msg" and payload.get("type") == "user_message":
        text = payload.get("message")
        if isinstance(text, str) and text.strip():
            out.append(("msg", pos, "o%d" % pos, "user", ts, text.strip()))
    elif kind == "response_item":
        item = payload.get("type")
        key = payload.get("id") if isinstance(payload.get("id"), str) else "o%d" % pos
        if item == "message" and payload.get("role") == "assistant" and isinstance(payload.get("content"), list):
            texts = [
                block["text"].strip()
                for block in payload["content"]
                if isinstance(block, dict)
                and block.get("type") in ("output_text", "text")
                and isinstance(block.get("text"), str)
                and block["text"].strip()
            ]
            if texts:
                out.append(("msg", pos, key, "assistant", ts, "\n\n".join(texts)))
        elif tools and item in ("function_call", "custom_tool_call", "local_shell_call"):
            args = payload.get("arguments", payload.get("input", payload.get("action")))
            name = payload.get("name") or ("shell" if item == "local_shell_call" else item)
            out.append(("tool", pos, "t:%s" % (payload.get("call_id") or key), ts, tool_line(name, args)))
    elif kind == "compacted":
        summary = payload.get("message")
        if isinstance(summary, str) and summary.strip():
            out.append(("msg", pos, "o%d" % pos, "summary", ts, summary.strip()))
    return out


def claude_wanted(line, tools):
    if b'"type":"user"' in line:
        return b'"type":"tool_result"' not in line
    if b'"type":"assistant"' in line:
        return tools or b'"type":"text"' in line
    return b'"custom-title"' in line or b'"ai-title"' in line


def pi_wanted(line, tools):
    if b'"type":"message"' in line:
        if b'"role":"toolResult"' in line or b'"role":"bashExecution"' in line:
            return False
        return tools or b'"role":"user"' in line or b'"type":"text"' in line
    return any(
        mark in line
        for mark in (b'"type":"session"', b'"type":"session_info"', b'"type":"compaction"', b'"type":"model_change"')
    )


def codex_wanted(line, tools):
    if b'"type":"response_item"' in line:
        if b'"role":"assistant"' in line:
            return True
        return tools and any(
            mark in line
            for mark in (b'"type":"function_call"', b'"type":"custom_tool_call"', b'"type":"local_shell_call"')
        )
    if b'"type":"event_msg"' in line:
        return b'"type":"user_message"' in line
    return any(mark in line for mark in (b'"type":"turn_context"', b'"type":"compacted"', b'"type":"session_meta"'))


PARSERS = {
    "claude": (claude_wanted, claude_events),
    "pi": (pi_wanted, pi_events),
    "codex": (codex_wanted, codex_events),
}


def lines_from(handle, start):
    handle.seek(start)
    pos = start
    for line in handle:
        yield pos, line
        pos += len(line)


def file_events(harness, handle, start, tools, complete_only):
    wanted, events = PARSERS[harness]
    end = start
    for pos, line in lines_from(handle, start):
        complete = line.endswith(b"\n")
        if complete_only and not complete:
            break
        end = pos + len(line)
        if wanted(line, tools) or b'": "' in line:
            rec = loads(line)
            if rec is not None:
                yield from events(rec, pos, tools)
    yield ("end", end)


def is_busy(error):
    text = str(error).lower()
    return "locked" in text or "busy" in text


def remove_index(path):
    for suffix in ("", "-wal", "-shm"):
        try:
            os.remove(path + suffix)
        except FileNotFoundError:
            pass


def connect(path):
    descriptor = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
    os.close(descriptor)
    db = sqlite3.connect(path, timeout=BUSY_SECONDS, isolation_level=None)
    deadline = time.monotonic() + BUSY_SECONDS
    while True:
        try:
            if db.execute("PRAGMA journal_mode").fetchone()[0].lower() != "wal":
                db.execute("PRAGMA journal_mode=WAL")
            break
        except sqlite3.OperationalError as error:
            if not is_busy(error) or time.monotonic() > deadline:
                db.close()
                raise
            time.sleep(0.05)
    db.execute("PRAGMA synchronous=NORMAL")
    return db


def schema_version(db):
    try:
        row = db.execute("SELECT value FROM meta WHERE key = 'schema'").fetchone()
    except sqlite3.OperationalError as error:
        if is_busy(error):
            raise
        return None
    return row[0] if row else None


def open_index():
    folder = state_dir()
    try:
        os.makedirs(folder, mode=0o700, exist_ok=True)
        os.chmod(folder, 0o700)
    except OSError as error:
        raise Fail("cannot create %s: %s" % (folder, error.strerror)) from None
    path = os.path.join(folder, "index.db")
    for attempt in range(2):
        try:
            db = connect(path)
            version = schema_version(db)
            if version == SCHEMA:
                return db
            if version is not None or db.execute("SELECT count(*) FROM sqlite_master").fetchone()[0]:
                db.close()
                remove_index(path)
                db = connect(path)
            db.execute("BEGIN IMMEDIATE")
            if schema_version(db) != SCHEMA:
                for statement in DDL:
                    db.execute(statement)
                db.execute("INSERT INTO meta(key, value) VALUES ('schema', ?)", (SCHEMA,))
            db.execute("COMMIT")
            return db
        except sqlite3.DatabaseError as error:
            if is_busy(error):
                raise
            if "fts5" in str(error).lower():
                raise Fail("this Python's SQLite has no FTS5 support, which the index needs.") from None
            if attempt:
                raise Fail("cannot open the index at %s: %s" % (path, error)) from None
            remove_index(path)
        except OSError as error:
            raise Fail("cannot open the index at %s: %s" % (path, error.strerror)) from None
    raise Fail("cannot open the index at %s." % path)


def find_root(start):
    path = os.path.realpath(start)
    probe = path
    while True:
        if os.path.exists(os.path.join(probe, ".git")):
            return probe
        parent = os.path.dirname(probe)
        if parent == probe:
            return path
        probe = parent


def project_root(project):
    if project:
        return os.path.realpath(os.path.expanduser(project))
    try:
        return find_root(os.getcwd())
    except OSError:
        raise Fail("the current directory no longer exists.", EXIT_USAGE) from None


def git_common(directory):
    marker = os.path.join(directory, ".git")
    if os.path.isdir(marker):
        return os.path.realpath(marker)
    try:
        with open(marker, encoding="utf-8", errors="replace") as handle:
            text = handle.read(4096).strip()
    except OSError:
        return None
    if not text.startswith("gitdir:"):
        return None
    target = text[len("gitdir:") :].strip()
    if not os.path.isabs(target):
        target = os.path.join(directory, target)
    target = os.path.realpath(target)
    return target.split(os.sep + "worktrees" + os.sep)[0] if os.sep + "worktrees" + os.sep in target else target


class Scope:
    def __init__(self, root):
        self.root = root
        self.prefixes = sorted({os.path.normpath(os.path.abspath(root)), os.path.normpath(os.path.realpath(root))})
        self.common = git_common(root)
        self.cache = {}

    def base(self, cwd):
        for prefix in self.prefixes:
            if cwd == prefix or cwd.startswith(prefix.rstrip(os.sep) + os.sep):
                return prefix
        return None

    def contains(self, cwd):
        if not cwd:
            return False
        cwd = os.path.normpath(cwd)
        if cwd in self.cache:
            return self.cache[cwd]
        base = self.base(cwd)
        result = base is not None
        probe = cwd
        while result and probe != base and len(probe) > len(base):
            if os.path.lexists(os.path.join(probe, ".git")):
                common = git_common(probe)
                if common is None or common != self.common:
                    result = False
            probe = os.path.dirname(probe)
        self.cache[cwd] = result
        return result


def claude_encode(path):
    return re.sub(r"[^A-Za-z0-9]", "-", path)


def claude_match(name, encoded):
    if encoded == "-":
        return True
    return name == encoded or name.startswith(encoded + "-") or (len(encoded) > 200 and name.startswith(encoded[:200]))


def pi_match(name, body):
    if not body:
        return name.startswith("--")
    return name == "--" + body + "--" or name.startswith("--" + body + "-")


def scandir(path):
    try:
        return list(os.scandir(path))
    except OSError:
        return []


def jsonl_in(directory):
    for entry in scandir(directory):
        if entry.name.endswith(".jsonl"):
            try:
                if entry.is_file(follow_symlinks=False):
                    yield entry.path, entry.stat(follow_symlinks=False)
            except OSError:
                continue


def candidate_files(prefixes):
    claude_codes = [claude_encode(prefix) for prefix in prefixes] if prefixes else None
    for entry in scandir(home(".claude", "projects")):
        if entry.is_dir(follow_symlinks=False) and (
            claude_codes is None or any(claude_match(entry.name, code) for code in claude_codes)
        ):
            for path, stat in jsonl_in(entry.path):
                yield "claude", path, stat
    pi_bodies = [re.sub(r"[/\\:]", "-", prefix.lstrip("/\\")) for prefix in prefixes] if prefixes else None
    for entry in scandir(home(".pi", "agent", "sessions")):
        if (
            entry.is_dir(follow_symlinks=False)
            and entry.name.startswith("--")
            and entry.name.endswith("--")
            and (pi_bodies is None or any(pi_match(entry.name, body) for body in pi_bodies))
        ):
            for path, stat in jsonl_in(entry.path):
                yield "pi", path, stat
    for directory, folders, names in os.walk(home(".codex", "sessions")):
        folders.sort()
        for name in names:
            if name.startswith("rollout-") and name.endswith(".jsonl"):
                path = os.path.join(directory, name)
                try:
                    yield "codex", path, os.lstat(path)
                except OSError:
                    continue


def file_session(harness, path):
    name = os.path.basename(path)[: -len(".jsonl")]
    if harness == "pi" and "_" in name:
        return name.rsplit("_", 1)[1]
    if harness == "codex":
        match = re.search(r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$", name)
        return match.group(1) if match else name
    return name


def peek(harness, path, size):
    info = {"session": file_session(harness, path), "cwd": None, "title": None, "rank": 0, "skip": 0}
    events = PARSERS[harness][1]

    def take(rec, pos):
        for event in events(rec, pos, False):
            if event[0] == "title" and event[1] >= info["rank"]:
                info["title"], info["rank"] = event[2], event[1]
            elif event[0] == "cwd" and not info["cwd"]:
                info["cwd"] = event[1]
            elif event[0] == "session" and harness != "claude":
                info["session"] = event[1]
            elif event[0] == "skip":
                info["skip"] = 1

    try:
        with open(path, "rb") as handle:
            read = 0
            for pos, line in lines_from(handle, 0):
                if not line.endswith(b"\n"):
                    break
                read = pos + len(line)
                first = pos == 0
                if first or b"-title" in line or b'"session_info"' in line or (not info["cwd"] and b'"cwd":' in line):
                    rec = loads(line)
                    if rec is not None:
                        take(rec, pos)
                if harness != "claude" or (read >= PEEK_HEAD and info["cwd"]) or read >= PEEK_HEAD_MAX:
                    break
            if harness != "codex" and size > read:
                start = max(read, size - PEEK_TAIL)
                handle.seek(start)
                chunk = handle.read(size - start)
                if start > read:
                    chunk = chunk.split(b"\n", 1)[1] if b"\n" in chunk else b""
                for line in chunk.split(b"\n"):
                    if b"-title" in line or b'"session_info"' in line:
                        rec = loads(line)
                        if rec is not None:
                            take(rec, start)
    except OSError:
        return None
    if harness == "claude":
        sidecar = loads(read_small(path[: -len(".jsonl")] + "/custom-title.json") or "")
        if sidecar and isinstance(sidecar.get("customTitle"), str) and sidecar["customTitle"].strip():
            info["title"], info["rank"] = sidecar["customTitle"].strip(), 3
    return info


def read_small(path):
    try:
        with open(path, "rb") as handle:
            return handle.read(65536)
    except OSError:
        return None


def load_rows(db, where="1", params=()):
    cursor = db.execute("SELECT %s FROM files WHERE %s" % (FILE_COLUMNS, where), params)
    names = [column[0] for column in cursor.description]
    return [Row(zip(names, values)) for values in cursor]


def delete_file(db, file_id):
    db.execute("DELETE FROM messages WHERE file = ?", (file_id,))
    db.execute("DELETE FROM files WHERE id = ?", (file_id,))


UPSERT = (
    "INSERT INTO files(path, harness, session, cwd, title, title_rank, skip, size, mtime)"
    " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET"
    " session = excluded.session, cwd = coalesce(excluded.cwd, files.cwd), skip = excluded.skip,"
    " size = excluded.size, mtime = excluded.mtime,"
    " title = CASE WHEN excluded.title IS NOT NULL AND excluded.title_rank >= files.title_rank"
    " THEN excluded.title ELSE files.title END,"
    " title_rank = CASE WHEN excluded.title IS NOT NULL AND excluded.title_rank >= files.title_rank"
    " THEN excluded.title_rank ELSE files.title_rank END"
)


def refresh(db, prefixes, since_epoch=None):
    known = {row.path: row for row in load_rows(db)}
    seen = set()
    pending = []
    for harness, path, stat in candidate_files(prefixes):
        seen.add(path)
        if since_epoch is not None and stat.st_mtime < since_epoch:
            continue
        row = known.get(path)
        if row and row.size == stat.st_size and row.mtime == stat.st_mtime_ns:
            continue
        info = peek(harness, path, stat.st_size)
        if info is None:
            continue
        pending.append(
            (
                path,
                harness,
                info["session"],
                info["cwd"],
                info["title"],
                info["rank"],
                info["skip"],
                stat.st_size,
                stat.st_mtime_ns,
            )
        )
    gone = [row.id for path, row in known.items() if path not in seen and not os.path.exists(path)]
    if pending or gone:
        db.execute("BEGIN IMMEDIATE")
        try:
            db.executemany(UPSERT, [tuple(safe(v) if isinstance(v, str) else v for v in values) for values in pending])
            for file_id in gone:
                delete_file(db, file_id)
            db.execute("COMMIT")
        except BaseException:
            db.execute("ROLLBACK")
            raise


def store(db, row, events, reset):
    batch = []
    title = None
    end = None
    for event in events:
        kind = event[0]
        if kind == "msg":
            _, seq, key, role, ts, text = event
            batch.append((row.id, seq, role, ts, safe(text), safe(str(key))))
        elif kind == "title" and (title is None or event[1] >= title[0]):
            title = (event[1], event[2])
        elif kind == "end":
            end = event[1]
    if reset:
        db.execute("DELETE FROM messages WHERE file = ?", (row.id,))
    db.executemany("INSERT OR IGNORE INTO messages(file, seq, role, ts, text, key) VALUES (?, ?, ?, ?, ?, ?)", batch)
    count, started, updated = db.execute(
        "SELECT count(*), min(NULLIF(ts, '')), max(NULLIF(ts, '')) FROM messages WHERE file = ?", (row.id,)
    ).fetchone()
    db.execute(
        "UPDATE files SET messages = ?, started = ?, updated = ? WHERE id = ?", (count, started, updated, row.id)
    )
    if title is not None:
        db.execute(
            "UPDATE files SET title = ?, title_rank = ? WHERE id = ? AND title_rank <= ?",
            (safe(title[1]), title[0], row.id, title[0]),
        )
    return end


def stored_state(db, row):
    current = db.execute("SELECT offset, head FROM files WHERE id = ?", (row.id,)).fetchone()
    if current is None:
        return None
    return current[0], bytes(current[1]) if current[1] is not None else None


def commit_index(db, row, base, events, reset, values):
    db.execute("BEGIN IMMEDIATE")
    try:
        if stored_state(db, row) == base:
            store(db, row, events, reset)
            db.execute("UPDATE files SET offset = ?, istat = ?, head = ? WHERE id = ?", values + (row.id,))
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise


def index_jsonl(db, row):
    base = stored_state(db, row)
    if base is None:
        return
    offset, old = base
    try:
        with open(row.path, "rb") as handle:
            status = os.fstat(handle.fileno())
            head = handle.read(HEAD_BYTES)
            reset = old is not None and (status.st_size < offset or head[: len(old)] != old)
            start = 0 if reset else offset
            if old is not None and not reset and start >= status.st_size:
                events = [("end", start)]
            else:
                events = list(file_events(row.harness, handle, start, False, True))
    except OSError:
        return
    commit_index(db, row, base, events, reset, (events[-1][1], status.st_mtime_ns, sqlite3.Binary(head)))


def needs_index(row):
    return row.head is None or row.offset != row.size or row.istat != row.mtime


def prepare(db, root, harness=None, since=None):
    since_ts, since_epoch = since_bounds(since)
    scope = Scope(root)
    refresh(db, scope.prefixes, since_epoch)
    rows = [
        row
        for row in load_rows(db, "skip = 0")
        if (harness is None or row.harness == harness)
        and scope.contains(row.cwd)
        and (since_epoch is None or row.mtime >= since_epoch * 1e9)
    ]
    todo = [row for row in rows if needs_index(row)]
    fresh = [row for row in todo if row.head is None]
    started = time.monotonic()
    announced = False
    for row in todo:
        index_jsonl(db, row)
        if fresh and not announced and time.monotonic() - started > PROGRESS_SECONDS:
            megabytes = sum(r.size for r in fresh) / 1e6
            warn(
                "building the index for %s: %d transcripts, %.0f MB. Later runs only read new lines."
                % (root, len(fresh), megabytes)
            )
            announced = True
    ids = {row.id for row in rows}
    return [row for row in load_rows(db, "skip = 0") if row.id in ids], since_ts


def codex_titles():
    titles = {}
    try:
        with open(home(".codex", "session_index.jsonl"), "rb") as handle:
            for line in handle:
                rec = loads(line)
                if rec and isinstance(rec.get("id"), str) and isinstance(rec.get("thread_name"), str):
                    titles[rec["id"]] = (rec["thread_name"].strip(), norm_ts(rec.get("updated_at")))
    except OSError:
        pass
    return titles


def label(row, codex):
    if row.title:
        return row.title
    if row.harness == "codex" and row.session in codex and codex[row.session][0]:
        return codex[row.session][0]
    return None


def row_time(row):
    if row.updated:
        return row.updated
    return mtime_ts(row.mtime)


def emit(text):
    sys.stdout.write(text if text.endswith("\n") else text + "\n")


def with_index(command):
    def run(args):
        db = open_index()
        try:
            return command(db, args)
        finally:
            db.close()

    return run


@with_index
def cmd_search(db, args):
    root = project_root(args.project)
    terms = []
    for arg in args.query:
        parts = arg.split('"')
        pieces = []
        if len(parts) > 1:
            for index, part in enumerate(parts):
                pieces += [part] if index % 2 else part.split()
        else:
            pieces = [arg]
        for piece in pieces:
            tokens = WORD.findall(piece)
            if tokens:
                terms.append('"%s"' % " ".join(tokens))
    if not terms:
        raise Fail("the query has no searchable words.", EXIT_USAGE)
    match = " ".join(terms)
    rows, since_ts = prepare(db, root, args.harness, args.since)
    by_id = {row.id: row for row in rows}
    db.execute("CREATE TEMP TABLE IF NOT EXISTS scope(id INTEGER PRIMARY KEY)")
    db.execute("DELETE FROM temp.scope")
    db.executemany("INSERT INTO temp.scope(id) VALUES (?)", [(row_id,) for row_id in by_id])
    sql = (
        "SELECT m.id, m.file, m.ts, m.role FROM fts JOIN messages m ON m.id = fts.rowid"
        " JOIN temp.scope s ON s.id = m.file WHERE fts MATCH ?"
    )
    params = [match]
    if since_ts:
        sql += " AND m.ts >= ?"
        params.append(since_ts)
    sql += " ORDER BY bm25(fts), m.ts DESC"
    order = []
    hits = {}
    for message_id, file_id, ts, role in db.execute(sql, params):
        if file_id not in hits:
            hits[file_id] = []
            order.append(file_id)
        if len(hits[file_id]) < 3:
            hits[file_id].append((message_id, ts, role))
    if not order:
        emit("No matches for %s in sessions of %s." % (match, root))
        return 0
    chosen = order[: args.limit]
    wanted = [hit[0] for file_id in chosen for hit in hits[file_id]]
    marked = {}
    for start in range(0, len(wanted), 500):
        part = wanted[start : start + 500]
        query = (
            "SELECT rowid, highlight(fts, 0, char(2), char(3)) FROM fts WHERE fts MATCH ? AND rowid IN (%s)"
            % ",".join("?" * len(part))
        )
        marked.update(db.execute(query, [match] + part).fetchall())
    codex = codex_titles()
    out = []
    for file_id in chosen:
        row = by_id[file_id]
        name = label(row, codex) or row.session[:8]
        out.append("%s %s %s  [read %s]" % (local(row_time(row), "%Y-%m-%d"), row.harness, name, row.session))
        for message_id, ts, role in sorted(hits[file_id], key=lambda hit: (hit[1], hit[0])):
            out.append("  %s %s: %s" % (role, local(ts), snippet(marked.get(message_id, ""))))
    if len(order) > len(chosen):
        out.append("%d more sessions match. Raise --limit to see them." % (len(order) - len(chosen)))
    emit("\n".join(out))
    return 0


def snippet(marked):
    flat = " ".join(marked.split())
    start = max(flat.find("\x02"), 0)
    plain = flat.replace("\x02", "").replace("\x03", "")
    left = max(0, start - 60)
    right = min(len(plain), left + SNIPPET)
    left = max(0, right - SNIPPET)
    return ("..." if left else "") + plain[left:right] + ("..." if right < len(plain) else "")


@with_index
def cmd_list(db, args):
    root = project_root(args.project)
    rows, since_ts = prepare(db, root, None, args.since)
    rows = [row for row in rows if not since_ts or row_time(row) >= since_ts]
    if not rows:
        emit("No sessions found for %s." % root)
        return 0
    rows.sort(key=row_time, reverse=True)
    codex = codex_titles()
    out = [
        "%s  %-8s %5d  %s" % (local(row_time(row)), row.harness, row.messages, label(row, codex) or row.session)
        for row in rows[: args.limit]
    ]
    if len(rows) > args.limit:
        out.append("%d older sessions left out. Raise --limit to see them." % (len(rows) - args.limit))
    emit("\n".join(out))
    return 0


def name_session_rows():
    rows = []
    try:
        with open(name_session_path(), encoding="utf-8", errors="replace") as handle:
            for number, line in enumerate(handle):
                fields = line.rstrip("\n").split("\t")
                if number and len(fields) >= 5:
                    rows.append(fields[:5])
    except OSError:
        pass
    return rows


def like_prefix(text):
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def resolve(db, ref):
    ref = ref.strip()
    if not ref:
        raise Fail("name a session title or id.", EXIT_USAGE)
    quick = [row for row in load_rows(db, "session = ? AND skip = 0", (ref,)) if os.path.exists(row.path)]
    if len(quick) == 1:
        return quick[0]
    refresh(db, None)
    exact = load_rows(db, "session = ? AND skip = 0", (ref,))
    if len(exact) == 1:
        return exact[0]
    if exact:
        ambiguous(ref, exact)
    codex = codex_titles()
    name_session = name_session_rows()
    found = {}
    deleted = []
    for folded in (False, True):
        key = ref.lower() if folded else ref

        def same(value, folded=folded, key=key):
            return isinstance(value, str) and (value.strip().lower() if folded else value.strip()) == key

        if len(ref) >= 4 and not folded:
            for row in load_rows(db, "session LIKE ? ESCAPE '\\' AND skip = 0", (like_prefix(ref),)):
                found[row.id] = row
        if folded:
            title_rows = [row for row in load_rows(db, "title IS NOT NULL AND skip = 0") if row.title.lower() == key]
        else:
            title_rows = load_rows(db, "title = ? AND skip = 0", (key,))
        for row in title_rows:
            found[row.id] = row
        for session, (name, updated) in codex.items():
            if same(name):
                rows = load_rows(db, "session = ? AND harness = 'codex'", (session,))
                for row in rows:
                    if not row.skip:
                        found[row.id] = row
                if not rows:
                    deleted.append((name, updated, "codex"))
        for title, session, harness, date, transcript in name_session:
            if same(title):
                rows = load_rows(db, "session = ?", (session,))
                for row in rows:
                    if not row.skip:
                        found[row.id] = row
                if not rows and not os.path.exists(transcript):
                    deleted.append((title, norm_ts(date), harness))
        if found or deleted:
            break
    if len(found) == 1:
        return next(iter(found.values()))
    if found:
        ambiguous(ref, list(found.values()))
    if deleted:
        lines = [
            'The %s session "%s" from %s was deleted: its transcript no longer exists.'
            % (harness, title, local(date, "%Y-%m-%d") if date else "an unknown date")
            for title, date, harness in deleted
        ]
        raise Fail("\n".join(lines))
    raise Fail('no session has the title or id "%s".' % ref)


def ambiguous(ref, rows):
    codex = codex_titles()
    rows = sorted(rows, key=row_time, reverse=True)
    emit(
        "\n".join(
            "%s  %-8s %s  %s  %s"
            % (local(row_time(row)), row.harness, row.session, row.cwd or "unknown directory", label(row, codex) or "")
            for row in rows[:30]
        ).rstrip()
    )
    if len(rows) > 30:
        emit("%d more sessions match." % (len(rows) - 30))
    raise Fail(
        '%d sessions match "%s". Ask the user which one, then pass its id to read.' % (len(rows), ref), EXIT_AMBIGUOUS
    )


def load_session(row):
    items = []
    models = []
    cwd = row.cwd
    seen = set()
    try:
        with open(row.path, "rb") as handle:
            events = list(file_events(row.harness, handle, 0, True, False))
    except OSError as error:
        raise Fail("cannot read %s: %s" % (row.path, error.strerror)) from None
    for event in events:
        kind = event[0]
        if kind == "msg" or kind == "tool":
            key = event[2]
            if key in seen:
                continue
            seen.add(key)
            if kind == "msg":
                items.append(Row(role=event[3], ts=event[4], text=event[5]))
            else:
                items.append(Row(role="tool", ts=event[3], text=event[4]))
        elif kind == "model" and event[1] not in models:
            models.append(event[1])
        elif kind == "cwd" and not cwd:
            cwd = event[1]
    return items, models, cwd


def header(row, items, models, cwd):
    stamps = [item.ts for item in items if item.ts]
    title = label(row, codex_titles()) or "(untitled)"
    return "\n".join(
        [
            "Session: %s" % title,
            "Harness: %s" % row.harness,
            "ID: %s" % row.session,
            "Directory: %s" % (cwd or "unknown"),
            "First: %s" % (local(min(stamps)) if stamps else "unknown"),
            "Last: %s" % (local(max(stamps)) if stamps else "unknown"),
            "Models: %s" % (", ".join(models) or "unknown"),
            "Transcript: %s" % row.path,
        ]
    )


def build_turns(items, numbers, start):
    turns = []
    current = None
    for index in range(start, len(items)):
        item = items[index]
        if item.role == "user":
            current = Row(number=numbers[index], prompt=item, reply=None, tools=[])
            turns.append(current)
            continue
        if current is None:
            current = Row(number=None, prompt=None, reply=None, tools=[])
            turns.append(current)
        if item.role == "assistant":
            current["reply"] = item
            current["tools"] = []
        elif item.role == "tool":
            current["tools"].append(item)
    return turns


def render_turn(turn, limit, last, orphan):
    stamp = (turn.prompt or turn.reply or (turn.tools or [Row(ts="")])[0]).ts
    title = "### Turn %d, %s" % (turn.number, local(stamp)) if turn.number else "### %s, %s" % (orphan, local(stamp))
    lines = [title]
    if turn.prompt:
        lines.append("User: " + clip(turn.prompt.text, limit))
    lines.append("Assistant: " + (clip(turn.reply.text, limit) if turn.reply else "(no text reply)"))
    if last and turn.tools:
        shown = turn.tools[-TAIL_TOOLS:]
        lines.append("Tool calls after the last reply (%d):" % len(turn.tools))
        if len(turn.tools) > len(shown):
            lines.append("[%d earlier tool calls left out]" % (len(turn.tools) - len(shown)))
        lines += [item.text for item in shown]
    return "\n".join(lines) + "\n"


def render_resume(row, items, models, cwd, full):
    top = header(row, items, models, cwd)
    if not items:
        return top + "\n\nThe session has no prompts or replies."
    numbers = {}
    for index, item in enumerate(items):
        if item.role == "user":
            numbers[index] = len(numbers) + 1
    summaries = [index for index, item in enumerate(items) if item.role == "summary"]
    summary = items[summaries[-1]] if summaries else None
    turns = build_turns(items, numbers, summaries[-1] + 1 if summaries else 0)
    orphan = "Continued after the compaction" if summary else "Before the first prompt"
    limit = 0 if full else ITEM_CAP
    blocks = [render_turn(turn, limit, index == len(turns) - 1, orphan) for index, turn in enumerate(turns)]
    lossy = not full and any(
        len(text) > ITEM_CAP
        for turn in turns
        for text in ((turn.prompt or Row(text="")).text, (turn.reply or Row(text="")).text)
    )
    first = next((item for item in items if item.role == "user"), None)
    lead = ""
    chosen = blocks
    if full:
        if summary:
            lead = "## Compaction summary, %s\n%s\n" % (local(summary.ts), summary.text)
    else:
        budget = CAP - len(top) - 300
        total = sum(len(block) for block in blocks)
        if summary:
            reserve = min(len(summary.text) + 60, budget // 3)
        elif total <= budget or first is None:
            reserve = 0
        else:
            reserve = min(len(first.text) + 60, budget // 4)
        chosen = []
        used = 0
        for block in reversed(blocks):
            if used + len(block) > budget - reserve:
                break
            chosen.insert(0, block)
            used += len(block)
        if not chosen and turns:
            chosen = [render_turn(turns[-1], max((budget - reserve) // 2 - 100, 200), True, orphan)]
            used = len(chosen[0])
            lossy = True
        if summary:
            room = max(budget - used - 60, reserve - 60)
            lossy = lossy or len(summary.text) > room
            lead = "## Compaction summary, %s\n%s\n" % (local(summary.ts), clip(summary.text, room))
        elif reserve:
            lossy = lossy or len(first.text) > reserve - 60
            lead = "## First prompt, %s\n%s\n" % (local(first.ts), clip(first.text, reserve - 60))
    hint = "Run read %s --full for all of it, or --grep <regex> for one part." % row.session
    left_out = len(blocks) - len(chosen)
    where = "after the compaction" if summary else "in the session"
    parts = [top, ""]
    if lead:
        parts.append(lead)
    if left_out:
        parts.append("## Latest turns %s: %d of %d" % (where, len(chosen), len(blocks)))
        parts.append("[%d earlier turns left out. %s]\n" % (left_out, hint))
    else:
        parts.append("## Turns %s: %d\n" % (where, len(blocks)))
    parts += chosen
    text = "\n".join(parts).rstrip()
    if lossy or left_out:
        text += "\n\n[Text was left out to keep this view near %d characters. %s]" % (CAP, hint)
    return text


def render_grep(row, items, models, cwd, pattern, context, full):
    top = header(row, items, models, cwd)
    found = [(index, pattern.search(item.text)) for index, item in enumerate(items)]
    found = [(index, match) for index, match in found if match]
    if not found:
        return top + "\n\nNo message matches /%s/." % pattern.pattern
    positions = {index: match.start() for index, match in found}
    ranges = []
    for index, _ in found:
        low, high = max(0, index - context), min(len(items) - 1, index + context)
        if ranges and low <= ranges[-1][1] + 1:
            ranges[-1][1] = max(ranges[-1][1], high)
        else:
            ranges.append([low, high])
    out = [top, "", "## Messages matching /%s/: %d of %d" % (pattern.pattern, len(found), len(items))]
    size = sum(len(line) for line in out)
    shown = 0
    for low, high in ranges:
        out.append("--")
        for index in range(low, high + 1):
            item = items[index]
            if index in positions:
                text = item.text if full else around(item.text, positions[index], ITEM_CAP)
            else:
                text = item.text if full else clip(item.text, NEIGHBOR_CAP)
            entry = "#%d %s %s\n%s" % (index + 1, item.role, local(item.ts), text)
            if not full and shown and size + len(entry) > CAP:
                rest = sum(1 for position in positions if position >= index)
                out.append(
                    "[Output stopped near %d characters. %d matching messages left out. Run with --full, or use a"
                    " narrower --grep.]" % (CAP, rest)
                )
                return "\n".join(out)
            out.append(entry)
            size += len(entry) + 1
            shown += 1
    return "\n".join(out)


@with_index
def cmd_read(db, args):
    if args.context is not None and not args.grep:
        raise Fail("--context works only with --grep.", EXIT_USAGE)
    pattern = None
    if args.grep:
        try:
            pattern = re.compile(args.grep)
        except re.error as error:
            raise Fail("--grep is not a valid regular expression: %s." % error, EXIT_USAGE) from None
    row = resolve(db, args.ref)
    if not os.path.exists(row.path):
        raise Fail("the transcript of session %s was deleted." % row.session)
    items, models, cwd = load_session(row)
    if pattern is not None:
        emit(render_grep(row, items, models, cwd, pattern, 1 if args.context is None else args.context, args.full))
    else:
        emit(render_resume(row, items, models, cwd, args.full))
    return 0


def at_least(low):
    def parse(value):
        try:
            number = int(value)
        except ValueError:
            number = low - 1
        if number < low:
            raise argparse.ArgumentTypeError("use a whole number of %d or more" % low)
        return number

    return parse


def parser():
    main = argparse.ArgumentParser(prog="sessions.py", description="Find and resume past agent sessions.")
    commands = main.add_subparsers(dest="command", metavar="{search,read,list}")
    commands.required = True
    search = commands.add_parser("search", help="full-text search in the sessions of this project")
    search.add_argument("query", nargs="+", help="words to match; a quoted phrase must match in order")
    search.add_argument("--project", help="root of another project to search")
    search.add_argument("--harness", choices=HARNESSES)
    search.add_argument("--since", metavar="YYYY-MM-DD")
    search.add_argument("--limit", type=at_least(1), default=10, help="sessions to show (default 10)")
    search.set_defaults(func=cmd_search)
    read = commands.add_parser("read", help="resume view of one session, found by title or id in any project")
    read.add_argument("ref", metavar="title-or-id")
    read.add_argument("--grep", metavar="REGEX", help="show the messages that match, with neighbors")
    read.add_argument("--context", type=at_least(0), metavar="N", help="neighbor messages for --grep (default 1)")
    read.add_argument("--full", action="store_true", help="remove the output cap")
    read.set_defaults(func=cmd_read)
    listing = commands.add_parser("list", help="recent sessions of this project")
    listing.add_argument("--project", help="root of another project to list")
    listing.add_argument("--since", metavar="YYYY-MM-DD")
    listing.add_argument("--limit", type=at_least(1), default=20, help="sessions to show (default 20)")
    listing.set_defaults(func=cmd_list)
    return main


def main(argv=None):
    args = parser().parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")
    try:
        return args.func(args)
    except Fail as error:
        if str(error):
            warn(str(error))
        return error.code
    except sqlite3.DatabaseError as error:
        if is_busy(error):
            warn("the index is busy because another run is writing to it. Try again in a moment.")
        else:
            warn("index error (%s). Delete %s to rebuild it." % (error, os.path.join(state_dir(), "index.db")))
        return EXIT_MISSING
    except BrokenPipeError:
        try:
            sys.stdout = open(os.devnull, "w")
        except OSError:
            pass
        return 0
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
