"""Checks for check-writing.sh: STE prose, dashes, portability, attribution, and comments.

Usage: writing.py file <path> <top> <refs 0|1> <ste 0|1> <comments 0|1> | command | diff <old> <new> <label> | staged
Staged mode checks the comments that a commit adds. The agents.comments Git setting turns the comment check off.
Command mode probes the STE scope only when the text has an STE finding, and a failed probe
means off. Exit 2 blocks and prints findings in the diagnostics.py format. Any failure exits 0.
"""

import json
import os
import re
import shlex
import subprocess
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import comments
import diagnostics as dx

RSQ, LDQ, RDQ, EN, EM = (chr(c) for c in (0x2019, 0x201C, 0x201D, 0x2013, 0x2014))
APOS = "['" + RSQ + "]"
LIMIT = 10
RELATED_LIMIT = 20
BLOB_LIMIT = 500_000
MAX_WORDS = 25
WORDISH = re.compile("[A-Za-z0-9'&/" + RSQ + "-]+")
CONTRACTION = re.compile(
    r"\b\w+n" + APOS + r"t\b|\b\w+" + APOS + r"(?:re|ll|ve|m|d)\b|"
    r"\b(?:it|that|there|what|let|who|here|he|she)" + APOS + r"s\b",
    re.IGNORECASE,
)
FULL = {"can't": "cannot", "won't": "will not", "shan't": "shall not", "let's": "let us"}
TAILS = {"re": "are", "ll": "will", "ve": "have", "m": "am"}
SESSION_LINK = re.compile(r"claude\.ai/code/session_\w+")
SESSION_TRAILER = re.compile(r"^\s*Claude-Session:", re.MULTILINE)
PRIVATE_LINK = re.compile(r"claude\.ai/(?:artifact|code|chat|project|share)s?/", re.IGNORECASE)
AI_COAUTHOR = re.compile(
    r"^\s*Co-authored-by:.*\b(claude|anthropic|codex|openai|copilot|cursor|gemini)\b",
    re.IGNORECASE | re.MULTILINE,
)
GENERATED = re.compile(
    r"^.*\bGenerated (?:with|by) \[?(?:Claude|Codex|Copilot|Cursor|Gemini)", re.IGNORECASE | re.MULTILINE
)
DASH = re.compile("[" + EN + EM + "]")
USER_PATH = re.compile(
    r"/Users/(?!Shared(?![A-Za-z0-9._-]))[A-Za-z0-9._-]+"
    r"|(?<![\w.~$/-])/home/(?!linuxbrew(?![A-Za-z0-9._-]))[A-Za-z0-9._-]+"
)
HOME_REF = re.compile(r"(?:~|\$HOME|\$\{HOME\})/(?:\.agents|\.claude|\.codex|Developer)(?=/|[^A-Za-z0-9_.-]|$)")
QUOTED = re.compile(r"\"[^\"]*\"|" + LDQ + "[^" + RDQ + "]*" + RDQ)
HEREDOC = re.compile(r"<<-?[ \t]*(['\"]?)([A-Za-z_]\w*)\1([^\n]*)\n(.*?)\n[ \t]*\2[ \t]*(?=\n|$)", re.DOTALL)
CC_PREFIX = re.compile(r"\A[a-z]+(?:\([^)]*\))?!?:\s+")
SHELLS = {"sh", "bash", "zsh", "dash", "ksh"}
WRAPPERS = {"env", "command", "exec", "nohup", "time", "nice", "timeout", "sudo", "doas", "xargs", "stdbuf"}
DASH_HINT = "Replace it with a period, comma, colon, hyphen, or parentheses."
DISCLOSURE_HINT = "When a repository AI policy requires a disclosure, write it as a plain sentence in the body."
PRIVATE_HINT = "Artifacts, sessions, and chats are owner-scoped. Describe the result or attach images instead."
COMMENT_HINT = (
    "Remove it, and make the code clear enough to need no comment. A directive, a script header, and JSDoc on an "
    "export of a published package are permitted. A label of 4 words or fewer and a doc comment are permitted only "
    "when the file, or the files near a new file, already use that kind. When the repository needs this comment, "
    "ask the user. Only when the user agrees, commit with `git -c agents.comments=true commit`."
)


def dash_message(m):
    return ("Em" if m.group(0) == EM else "En") + " dash is not allowed."


class Unit:
    def __init__(self):
        self.text, self.segs = "", []

    def add(self, s, line, col):
        if self.text:
            self.text += " "
        self.segs.append((len(self.text), line, col))
        self.text += s

    def locate(self, offset):
        i = max(k for k, seg in enumerate(self.segs) if seg[0] <= offset)
        start, line, col = self.segs[i]
        end = self.segs[i + 1][0] - 1 if i + 1 < len(self.segs) else len(self.text)
        return line, col + offset - start + 1, end - offset


def blank(m):
    return re.sub(r"[^\n]", " ", m.group(0))


def prose_units(text):
    text = re.sub(r"\A---\n.*?\n---\n", blank, text, flags=re.DOTALL)
    text = re.sub(r"<!--.*?-->", blank, text, flags=re.DOTALL)
    units, buf, fence, last_item = [], None, None, False

    def flush():
        nonlocal buf
        if buf:
            units.append(buf)
            buf = None

    for n, line in enumerate(text.splitlines(), 1):
        s = line.strip()
        lead = len(line) - len(line.lstrip())
        if fence:
            if s.startswith(fence):
                fence = None
            continue
        m = re.match(r"(`{3,}|~{3,})", s)
        if m:
            flush()
            fence, last_item = m.group(1), False
            continue
        if not s or s.startswith(("#", "|", ">", "<", "import ", "export ")):
            flush()
            last_item = False
            continue
        item = re.match(r"(?:[-*+]|\d+[.)])\s+(.*)", s)
        if item:
            flush()
            unit = Unit()
            unit.add(item.group(1), n, lead + item.start(1))
            units.append(unit)
            last_item = True
            continue
        if last_item and line[:1] in (" ", "\t") and not buf:
            units[-1].add(s, n, lead)
            continue
        last_item = False
        if buf is None:
            buf = Unit()
        buf.add(s, n, lead)
    flush()
    return units


def clean(unit):
    unit = re.sub(r"`[^`]*`", " CODE ", unit)
    unit = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", unit)
    unit = re.sub(r"<?https?://\S+>?", " URL ", unit)
    return QUOTED.sub(" QUOTED ", unit)


def mask(unit):
    def fill(ch):
        return lambda m: ch * len(m.group(0))

    def link(m):
        a, b = m.start(1) - m.start(0), m.end(1) - m.start(0)
        return " " * a + m.group(1) + " " * (len(m.group(0)) - b)

    unit = re.sub(r"`[^`]*`", fill("C"), unit)
    unit = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", link, unit)
    unit = re.sub(r"<?https?://\S+>?", fill("U"), unit)
    return QUOTED.sub(fill("Q"), unit)


def sentences(text):
    out = []
    for unit in prose_units(text):
        masked = mask(unit.text)
        cuts = [0] + [m.end() for m in re.finditer(r"(?<=[.!?:])\s+", masked)] + [len(masked)]
        for i in range(1, len(cuts)):
            a, b = cuts[i - 1], cuts[i]
            raw = unit.text[a:b]
            a += len(raw) - len(raw.lstrip())
            b = a + len(raw.strip())
            key = " ".join(clean(unit.text[a:b]).split())
            if key and WORDISH.search(key):
                out.append({"unit": unit, "start": a, "masked": masked[a:b], "key": key})
    return out


def count_words(sentence):
    s = re.sub(r"\([^)]*\)", " PAREN ", sentence)
    s = re.sub(r"\*\*|\*|__|_|#+", " ", s)
    return len(WORDISH.findall(s))


def expand(word):
    w = word.replace(RSQ, "'")
    low = w.lower()
    if low in FULL:
        return f"`{FULL[low]}`"
    if low.endswith("n't"):
        return f"`{w[:-3]} not`"
    stem, _, tail = w.partition("'")
    tail = tail.lower()
    if tail == "d":
        return f"`{stem} would` or `{stem} had`"
    if tail == "s":
        return f"`{stem} is` or `{stem} has`"
    return f"`{stem} {TAILS.get(tail, tail)}`"


def ste_diags(fresh, text, label, max_words=MAX_WORDS):
    out = []

    def add(s, off, length, rule, message, hint=""):
        line, col, room = s["unit"].locate(s["start"] + off)
        out.append(dx.diagnostic(rule, message, label, text, line, col, min(length, room), hint))

    for s in fresh:
        ms = s["masked"]
        m = CONTRACTION.search(ms)
        if m:
            word = s["unit"].text[s["start"] + m.start() : s["start"] + m.end()]
            add(
                s,
                m.start(),
                len(word),
                "ste(4.2)",
                f"Unexpected contraction '{word}'.",
                f"Replace `{word}` with {expand(word)}.",
            )
        i = ms.find(";")
        if i >= 0:
            add(s, i, 1, "ste(8.1)", "Unexpected semicolon.", "Split the text into two sentences.")
        n = count_words(s["key"])
        if n > max_words:
            add(s, 0, len(ms), "ste(6.3)", f"Sentence has {n} words, expected {max_words} or fewer.")
    return out


def compare(old, new, label):
    before, after = sentences(old), sentences(new)
    seen, kept = {s["key"] for s in before}, {s["key"] for s in after}
    fresh = [s for s in after if s["key"] not in seen]
    gone = [count_words(s["key"]) for s in before if s["key"] not in kept]
    return ste_diags(fresh, new, label, max([MAX_WORDS] + gone))


def changed_lines(old, new):
    left = Counter(old.splitlines())
    offset = 0
    for line in new.splitlines(keepends=True):
        bare = line.rstrip("\r\n")
        if left[bare] > 0:
            left[bare] -= 1
        else:
            yield offset, bare
        offset += len(line)


def boundary_diags(old, new, label, home_refs):
    checks = [
        ("writing(no-dash)", DASH, dash_message, DASH_HINT),
        (
            "portability(no-user-path)",
            USER_PATH,
            lambda m: f"Unexpected machine-specific path '{m.group(0)}'.",
            "Replace it with `$HOME`, `~`, `$HOMEBREW_PREFIX`, `$XDG_*`, or a relative path.",
        ),
    ]
    if home_refs:
        checks.append(
            (
                "portability(no-home-ref)",
                HOME_REF,
                lambda m: f"Unexpected reference '{m.group(0)}' outside this repository.",
                "A repository depends only on what it contains. Name a user-level procedure by its skill or command.",
            )
        )
    out = []
    for rule, regex, message, hint in checks:
        if len(regex.findall(new)) <= len(regex.findall(old)):
            continue
        found = [
            dx.at(rule, message(m), label, new, offset + m.start(), offset + m.end(), hint)
            for offset, line in changed_lines(old, new)
            for m in regex.finditer(line)
        ]
        out += found or [dx.diagnostic(rule, message(regex.search(new)), label, new, 1, 1, 1, hint)]
    return out


def comments_allowed(where):
    return git_out(where, "config", "--type=bool", "--get", "agents.comments") == "true"


def related_texts(top, path):
    """Returns the committed files with the same suffix in the nearest folder that has one."""
    suffix = Path(path).suffix
    if not suffix:
        return []
    names = git_out(top, "ls-tree", "-r", "-z", "--name-only", "HEAD").split("\0")
    names = [n for n in names if n.endswith(suffix) and n != path]
    folder = os.path.dirname(path)
    while folder:
        near = [n for n in names if os.path.dirname(n) == folder] or [n for n in names if n.startswith(folder + "/")]
        if near:
            break
        folder = os.path.dirname(folder)
    else:
        near = names
    blobs = read_blobs(top, [f"HEAD:{n}" for n in near[:RELATED_LIMIT]])
    return [text for text in blobs if text is not None]


def read_blobs(top, names):
    """Returns the text of each Git object, or None for a missing, binary, or large one."""
    r = subprocess.run(
        ["git", "-C", top, "cat-file", "--batch"],
        input="".join(n + "\n" for n in names).encode(),
        capture_output=True,
        timeout=20,
        check=True,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    )
    out, at = [], 0
    for _ in names:
        eol = r.stdout.index(b"\n", at)
        head = r.stdout[at:eol].split()
        at = eol + 1
        if head[-1] == b"missing":
            out.append(None)
            continue
        size = int(head[-1])
        data = r.stdout[at : at + size]
        at += size + 1
        out.append(None if size > BLOB_LIMIT or b"\0" in data[:8000] else data.decode("utf-8", "replace"))
    return out


def comment_diags(old, new, label, path, related, moved=None):
    return [
        dx.at("code(no-comment)", "Unexpected comment.", label, new, start, end, COMMENT_HINT)
        for start, end in comments.unexpected(old, new, path, related, moved)
    ]


def staged_mode():
    top = git_out(".", "rev-parse", "--show-toplevel")
    if not top or comments_allowed(top):
        sys.exit(0)
    raw = git_out(top, "diff", "--cached", "--raw", "-z", "--abbrev=64", "-M", "--no-ext-diff", "--diff-filter=ADMR")
    fields, changes = raw.split("\0"), []
    while len(fields) > 1:
        _, mode, old, new, kind = fields.pop(0).split()
        source = fields.pop(0)
        path = fields.pop(0) if kind.startswith("R") else source
        if mode in ("100644", "100755") or kind == "D":
            changes.append((path, None if kind == "A" else old, None if kind == "D" else new))
    paths = [path for path, _, new in changes if new]
    attrs = git_out(top, "check-attr", "--cached", "-z", "linguist-generated", "linguist-vendored", "--", *paths)
    values = attrs.split("\0")
    skipped = {values[i] for i in range(0, len(values) - 2, 3) if values[i + 2] in ("set", "true")}
    blobs = read_blobs(top, [oid for _, old, new in changes for oid in (old, new) if oid])
    texts, moved = [], Counter()
    for path, old, new in changes:
        before = blobs.pop(0) if old else ""
        after = blobs.pop(0) if new else ""
        if before is None or after is None:
            continue
        moved += comments.removed(before, after, path)
        if new and path not in skipped:
            texts.append((path, before, after))
    diags = []
    for path, before, after in texts:
        diags += comment_diags(
            before, after, path, os.path.join(top, path), lambda path=path: related_texts(top, path), moved
        )
    emit(diags)


def emit(diags):
    if diags:
        diags.sort(key=lambda d: (d["label"], d["line"], d["col"]))
        sys.stderr.write(dx.report(diags, LIMIT))
        sys.exit(2)
    sys.exit(0)


def file_mode(ti, path, top, home_refs, ste, no_comments):
    p = Path(path)
    old = p.read_text(encoding="utf-8") if p.is_file() else ""
    if "content" in ti:
        new = ti.get("content") or ""
    else:
        edits = ti.get("edits") or [
            {
                "old_string": ti.get("old_string"),
                "new_string": ti.get("new_string"),
                "replace_all": ti.get("replace_all"),
            }
        ]
        new = old
        for e in edits:
            o, n = e.get("old_string") or "", e.get("new_string") or ""
            if not o or o not in new:
                sys.exit(0)
            new = new.replace(o, n) if e.get("replace_all") else new.replace(o, n, 1)
    label = os.path.relpath(path, top) if top else p.name
    diags = boundary_diags(old, new, label, home_refs)
    if ste:
        diags += compare(old, new, label)
    if no_comments:
        found = comment_diags(old, new, label, path, lambda: related_texts(top, label))
        diags += found if found and not comments_allowed(top) else []
    emit(diags)


def resolve(val, is_file, bodies, cwd):
    m = re.search(r"__HD(\d+)__", val)
    if m:
        return bodies[int(m.group(1))]
    if is_file and "$(" not in val:
        val = os.path.expandvars(val)
    if "$" in val:
        return None
    if not is_file:
        return val
    if val == "-":
        return bodies[0] if bodies else None
    p = Path(val) if val.startswith("/") else Path(cwd) / val
    if not p.is_file() or p.stat().st_size > 200_000:
        return None
    return p.read_text(encoding="utf-8", errors="replace")


def collect(args, text_flags, file_flags, git):
    out, i = [], 0
    while i < len(args):
        a, val, is_file = args[i], None, False
        if a.startswith("--") and "=" in a:
            k, v = a.split("=", 1)
            if k in text_flags or k in file_flags:
                val, is_file = v, k in file_flags
        elif a in text_flags or a in file_flags:
            if i + 1 < len(args):
                val, is_file = args[i + 1], a in file_flags
                i += 1
        elif git and re.fullmatch(r"-[a-zA-Z]+[mF]", a) and i + 1 < len(args):
            val, is_file = args[i + 1], a.endswith("F")
            i += 1
        elif git and a.startswith(("-m", "-F")) and len(a) > 2:
            val, is_file = a[2:], a.startswith("-F")
        if val is not None:
            out.append((val, is_file))
        i += 1
    return out


def text_diags(text, label, ste_on):
    checks = [
        ("writing(no-dash)", DASH, dash_message, DASH_HINT),
        ("attribution(no-session-link)", SESSION_LINK, lambda m: "Session link is not allowed.", ""),
        ("attribution(no-session-link)", SESSION_TRAILER, lambda m: "Claude-Session trailer is not allowed.", ""),
        ("attribution(no-private-link)", PRIVATE_LINK, lambda m: "claude.ai link is not allowed.", PRIVATE_HINT),
        ("attribution(no-ai-credit)", AI_COAUTHOR, lambda m: "AI co-author line is not allowed.", DISCLOSURE_HINT),
        ("attribution(no-ai-credit)", GENERATED, lambda m: "Generated-with line is not allowed.", DISCLOSURE_HINT),
    ]
    out = []
    for rule, regex, message, hint in checks:
        for m in regex.finditer(text):
            start = m.start() + len(m.group(0)) - len(m.group(0).lstrip())
            out.append(dx.at(rule, message(m), label, text, start, m.end(), hint))
    prefix = CC_PREFIX.match(text)
    prose = " " * prefix.end() + text[prefix.end() :] if prefix else text
    ste = ste_diags(sentences(prose), text, label)
    return out + ste if ste and ste_on() else out


def git_out(where, *args):
    try:
        r = subprocess.run(["git", "-C", where, *args], capture_output=True, text=True, timeout=2, check=False)
    except (OSError, subprocess.SubprocessError):
        return ""
    return r.stdout.strip() if r.returncode == 0 else ""


def ste_scope(where, cache):
    where = os.path.normpath(where)
    if where not in cache:
        home = os.environ.get("HOME")
        common = git_out(where, "rev-parse", "--path-format=absolute", "--git-common-dir")
        cache[where] = bool(common) and (
            (bool(home) and common == home + "/.git")
            or git_out(where, "config", "--type=bool", "--get", "agents.ste") == "true"
        )
    return cache[where]


def unwrap(seg):
    i = 0
    while i < len(seg):
        word = os.path.basename(seg[i])
        if re.fullmatch(r"[A-Za-z_]\w*=.*", seg[i]):
            i += 1
        elif word == "rex":
            i = seg.index("--", i) + 1 if "--" in seg[i:] else len(seg)
        elif word in WRAPPERS:
            i += 1
            while i < len(seg) and (seg[i].startswith("-") or re.fullmatch(r"[0-9.]+[smhd]?", seg[i])):
                i += 2 if seg[i] in ("-u", "-g", "-n", "-C", "-s", "-k") else 1
        else:
            break
    return seg[i:]


def move(where, arg):
    home = os.environ.get("HOME")
    if home:
        arg = re.sub(r"\A\$(?:HOME|\{HOME\})(?=/|\Z)", lambda m: home, arg)
    arg = os.path.expanduser(arg)
    if arg == "-" or "$" in arg or "`" in arg:
        return None
    return os.path.join(where, arg)


def segments(cmd, bodies, cwd):
    def stash(m):
        bodies.append(m.group(4))
        return f"__HD{len(bodies) - 1}__{m.group(3)}"

    lex = shlex.shlex(HEREDOC.sub(stash, cmd), posix=True, punctuation_chars=";&|")
    lex.whitespace_split = True
    try:
        toks = list(lex)
    except ValueError:
        sys.exit(0)
    segs, cur = [], []
    for t in toks:
        if t and set(t) <= set(";&|"):
            segs.append((unwrap(cur), t))
            cur = []
            continue
        cur.append(t)
    segs.append((unwrap(cur), ""))
    out, where, piped = [], cwd, False
    for seg, sep in segs:
        if seg and os.path.basename(seg[0]) in SHELLS:
            for i, a in enumerate(seg[1:-1], 1):
                if re.fullmatch(r"-[A-Za-z]*c[A-Za-z]*", a):
                    out += segments(seg[i + 1], bodies, where)
                    break
        out.append((seg, where))
        if len(seg) == 2 and seg[0] == "cd" and not piped and sep not in ("|", "|&", "&"):
            where = move(where, seg[1]) or where
        piped = sep in ("|", "|&")
    return out


def command_mode(cmd, cwd):
    bodies, scopes = [], {}
    texts, diags = [], []
    for seg, where in segments(cmd, bodies, cwd):
        if seg:
            seg = [os.path.basename(seg[0])] + seg[1:]
        if len(seg) > 1 and seg[0] == "git":
            i = 1
            while i < len(seg) and seg[i].startswith("-"):
                if seg[i] == "-C" and i + 1 < len(seg):
                    where = move(where, seg[i + 1]) or os.path.join(where, seg[i + 1])
                i += 2 if seg[i] in ("-C", "-c", "--git-dir", "--work-tree") else 1
            if i < len(seg) and seg[i] in ("commit", "tag"):
                found = collect(seg[i + 1 :], ("-m", "--message", "--trailer"), ("-F", "--file"), True)
                texts.append((found, f"{seg[i]} message", where))
        if (
            len(seg) > 2
            and seg[0] == "gh"
            and seg[1] in ("pr", "issue", "release")
            and seg[2] in ("create", "edit", "comment", "review")
        ):
            found = collect(
                seg[3:],
                ("-t", "--title", "-b", "--body", "-n", "--notes"),
                ("-F", "--body-file", "--notes-file"),
                False,
            )
            texts.append((found, f"gh {seg[1]} text", where))
        if len(seg) > 1 and seg[0] == "gh" and seg[1] == "api":
            call = " ".join(seg)
            m = PRIVATE_LINK.search(call)
            if m:
                diags.append(
                    dx.at(
                        "attribution(no-private-link)",
                        "claude.ai link is not allowed.",
                        "gh api call",
                        call,
                        m.start(),
                        m.end(),
                        PRIVATE_HINT,
                    )
                )

    for found, label, where in texts:
        text = "\n\n".join(t for t in (resolve(v, f, bodies, where) for v, f in found) if t)
        if text:
            diags += text_diags(text, label, lambda where=where: ste_scope(where, scopes))
    emit(diags)


def payload():
    data = json.loads(sys.stdin.read())
    ti = data.get("tool_input") or {}
    if isinstance(ti, str):
        ti = json.loads(ti)
    return data, ti


def main():
    mode, args = sys.argv[1], sys.argv[2:]
    if mode == "diff":
        old = Path(args[0]).read_text(encoding="utf-8")
        new = Path(args[1]).read_text(encoding="utf-8")
        diags = boundary_diags(old, new, args[2], False)
        if args[2].endswith((".md", ".mdx")):
            diags += compare(old, new, args[2])
        emit(diags)
    if mode == "staged":
        staged_mode()
    data, ti = payload()
    if mode == "command":
        command_mode(ti.get("command") or "", data.get("cwd") or ".")
    if mode == "file":
        file_mode(ti, args[0], args[1], args[2] == "1", args[3] == "1", args[4] == "1")


try:
    main()
except SystemExit:
    raise
except Exception:  # noqa: BLE001
    sys.exit(0)
