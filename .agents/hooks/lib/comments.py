"""Finds the new comments in a source text that its file does not already use.

A directive, a license, the header of a script, and JSDoc on an export of a
published package are permitted. A label and a doc comment are permitted when the
file, or the related files of a new file, already use that kind. Each other new
comment is unexpected. A move or an edit of an old comment is not new.
"""

import json
import re
from collections import Counter
from functools import cache
from pathlib import Path

LABEL_WORDS = 4
LABEL_MINIMUM = 3

SLASH = {
    "ts",
    "tsx",
    "mts",
    "cts",
    "js",
    "jsx",
    "mjs",
    "cjs",
    "go",
    "rs",
    "swift",
    "kt",
    "java",
    "c",
    "h",
    "cc",
    "cpp",
    "hpp",
    "m",
}
SHELL = {"sh", "bash", "bats", "zsh", "ksh", "zsh-theme"}
PYTHON = {"py", "pyi"}
RUBY = {"rb", "rake"}
CSS = {"css", "scss", "less"}
DASHES = {"lua", "sql"}
SHEBANG = re.compile(r"\A#!\s*\S*?(?:env\s+(?:-\S+\s+)*)?(\w+?)[\d.]*\s*(?:\n|\Z)")
HEREDOC = {
    "shell": re.compile(r"<<-?\s*(['\"]?)([A-Za-z_]\w*)\1"),
    "ruby": re.compile(r"<<[-~](['\"]?)([A-Za-z_]\w*)\1"),
}
REGEX = re.compile(r"/(?![/*])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\[])+/")
REGEX_LEAD = re.compile(r"(?:^|[(,=:\[!&|?{;>]|\b(?:return|typeof|case))\s*$")
LUA_BRACKET = re.compile(r"\[(=*)\[")
LICENSE = re.compile(r"copyright|spdx-license|licensed under", re.IGNORECASE)
GENERATED = re.compile(r"@generated\b|\bdo not edit\b", re.IGNORECASE)
WORD = re.compile(r"\w[\w'/.-]*")
DIRECTIVE = re.compile(
    r"(?:compdef|autoload)\b|"
    r"\s*(?:shellcheck[ =]|shfmt|eslint-|oxlint-|biome-ignore|prettier-ignore|oxfmt-ignore|dprint-ignore|"
    r"@ts-(?:expect-error|ignore|nocheck|check)\b|/\s*<reference\b|@(?:jsx|jsxImportSource|flow|vite-ignore)\b|"
    r"noqa\b|type:\s*ignore|pragma[: ]|pylint:|ruff:|mypy:|pyright:|fmt:\s*(?:off|on|skip)|isort:|nosec\b|"
    r"[\w@/-]+-(?:disable|enable|ignore)\b|-?@diagnostic\b|luacheck:|selene:|stylua:|"
    r"nolint\b|rubocop:|frozen_string_literal:|(?:istanbul|c8|v8) ignore|webpack\w+:|[#@]\s*sourceMappingURL=|"
    r"vim?:|-\*-|syntax=|yaml-language-server:|:schema\b|cspell:|spell-checker:|go:\w|\+build\b|v?\d+(?:\.\d+)+\s*$)"
)


def family(path, text):
    name = Path(path).name
    suffix = name.rsplit(".", 1)[-1] if "." in name.lstrip(".") else ""
    for kind, suffixes in (
        ("slash", SLASH),
        ("shell", SHELL),
        ("python", PYTHON),
        ("ruby", RUBY),
        ("css", CSS),
        ("dashes", DASHES),
    ):
        if suffix in suffixes:
            return kind
    if text.startswith("#compdef"):
        return "shell"
    shebang = SHEBANG.match(text) if not suffix else None
    if not shebang:
        return None
    return "python" if shebang.group(1).startswith("python") else "shell" if shebang.group(1) in SHELL else None


def slash_comments(text, css=False):
    out, block, quote, offset = [], None, None, 0
    for line in text.splitlines(keepends=True):
        body, i = line.rstrip("\r\n"), 0
        if quote != "`":
            quote = None
        if block:
            end = body.find("*/")
            start, _, _, before = out[-1]
            out[-1] = (start, offset + (len(body) if end < 0 else end + 2), block, before)
            if end < 0:
                offset += len(line)
                continue
            block, i = None, end + 2
        while i < len(body):
            ch = body[i]
            if ch == "\\":
                i += 2
                continue
            if quote:
                quote = None if ch == quote else quote
            elif ch in "\"'`":
                quote = ch
            elif body.startswith("//", i) and body[i - 1 : i] != ":" and (not css or not body[:i].strip()):
                doc = body.startswith(("///", "//!"), i) and not body.startswith("////", i)
                out.append((offset + i, offset + len(body), "doc" if doc else "line", body[i + 2 :]))
                break
            elif body.startswith("/*", i):
                kind = "doc" if body.startswith("/**", i) and not body.startswith("/**/", i) else "block"
                end = body.find("*/", i + 2)
                out.append(
                    (
                        offset + i,
                        offset + (len(body) if end < 0 else end + 2),
                        kind,
                        body[i + 2 : None if end < 0 else end],
                    )
                )
                if end < 0:
                    block = kind
                    break
                i = end + 1
            elif ch == "/" and not css and REGEX_LEAD.search(body[:i]):
                literal = REGEX.match(body, i)
                i = literal.end() - 1 if literal else i
            i += 1
        offset += len(line)
    return out


def dash_comments(text, lua):
    out, i = [], 0

    def until(mark, start):
        end = text.find(mark, start)
        return len(text) if end < 0 else end

    while i < len(text):
        ch = text[i]
        bracket = LUA_BRACKET.match(text, i + 2 if text.startswith("--", i) else i) if lua else None
        if text.startswith("--", i) and not bracket:
            end = until("\n", i)
            out.append((i, end, "doc" if lua and text.startswith("---", i) else "line", text[i + 2 : end]))
        elif bracket:
            close = "]" + bracket.group(1) + "]"
            end = min(len(text), until(close, bracket.end()) + len(close))
            if ch == "-":
                body = text[bracket.end() : end]
                out.append((i, end, "doc" if body.startswith("@") else "block", body))
        elif not lua and text.startswith("/*", i):
            end = min(len(text), until("*/", i + 2) + 2)
            out.append((i, end, "block", text[i + 2 : end]))
        elif ch in "\"'":
            end = i + 1
            while end < len(text) and text[end] != ch and (not lua or text[end] != "\n"):
                end += 2 if lua and text[end] == "\\" else 1
            end += 1
        else:
            end = i + 1
        i = end
    return out


def mark_comments(text, kind):
    keeps_quote = kind == "shell"
    out, quote, heredoc, offset = [], None, None, 0
    for line in text.splitlines(keepends=True):
        body, i, start = line.rstrip("\r\n"), 0, None
        if heredoc:
            heredoc = None if body.strip() == heredoc else heredoc
            offset += len(line)
            continue
        if quote and len(quote) == 1 and not keeps_quote:
            quote = None
        while i < len(body):
            ch = body[i]
            if ch == "\\":
                i += 2
                continue
            if quote:
                if body.startswith(quote, i):
                    i += len(quote) - 1
                    quote = None
            elif kind == "python" and body.startswith(('"""', "'''"), i):
                quote = body[i : i + 3]
                i += 2
            elif ch in "\"'":
                quote = ch
            elif ch == "#" and (kind == "python" or i == 0 or body[i - 1].isspace()):
                start = i
                break
            i += 1
        if start is not None:
            out.append((offset + start, offset + len(body), "line", body[start + 1 :]))
        if kind in HEREDOC and not quote:
            opened = HEREDOC[kind].search(body if start is None else body[:start])
            heredoc = opened.group(2) if opened else None
        offset += len(line)
    return out


def header_end(text):
    offset = 0
    for line in text.splitlines(keepends=True):
        if line.strip() and not line.lstrip().startswith("#"):
            break
        offset += len(line)
    return offset


def is_published(path):
    for folder in Path(path).resolve().parents:
        manifest = folder / "package.json"
        if manifest.is_file():
            try:
                data = json.loads(manifest.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                return False
            return bool(data.get("name")) and data.get("private") is not True
    return False


@cache
def scan(text, path):
    kind = family(path, text)
    if kind == "slash" or kind == "css":
        return slash_comments(text, kind == "css"), 0
    if kind == "dashes":
        return dash_comments(text, path.endswith(".lua")), 0
    if kind:
        return mark_comments(text, kind), header_end(text) if kind == "shell" else 0
    return [], 0


def units(text, path, published=None):
    """Joins adjacent comment lines. With a published callback, drops JSDoc on an export."""
    found, header = scan(text, path)
    out = []
    for start, end, style, body in found:
        if start < header or DIRECTIVE.match(body) or (start == 0 and body.startswith("!")):
            continue
        if style == "doc" and published and text[end:].lstrip().startswith("export ") and published():
            continue
        own = text[text.rfind("\n", 0, start) + 1 : start].strip() in ("", "{")
        last = out[-1] if out else None
        joins = own and style != "block" and not text.startswith("/*", start)
        if last and joins and shape(last) == (style, own) and re.fullmatch(r"\n[ \t]*", text[last["end"] : start]):
            last.update(end=end, text=text[last["start"] : end])
        else:
            out.append({"start": start, "end": end, "style": style, "own": own, "text": text[start:end]})
    if out and is_header(text[: out[0]["start"]], out[0]["text"]):
        del out[0]
    return out


def is_header(lead, text):
    """A header is the first comment of an executable script, or a license at the top of any file."""
    return re.fullmatch(r"#!.*\s*", lead) is not None or (not lead.strip() and LICENSE.search(text) is not None)


def key(unit):
    return " ".join(unit["text"].split())


def shape(unit):
    return unit["style"], unit["own"]


def is_label(unit):
    text = unit["text"].rstrip(" \t\n*/")
    return len(WORD.findall(text)) <= LABEL_WORDS and not text.endswith((".", "!", "?"))


def uses(found, unit):
    if unit["style"] == "doc":
        return any(u["style"] == "doc" for u in found)
    return is_label(unit) and sum(shape(u) == shape(unit) and is_label(u) for u in found) >= LABEL_MINIMUM


def edits(old, new):
    """An edit keeps the kind, adds no line, and shares at least half of its words."""
    words = set(WORD.findall(new["text"].lower()))
    shared = words & set(WORD.findall(old["text"].lower()))
    grows = new["text"].count("\n") > old["text"].count("\n")
    return shape(old) == shape(new) and not grows and len(shared) * 2 >= len(words)


def follows(old, unit, path, related):
    if old:
        return uses(old, unit)
    files = [units(text, path) for text in related()]
    if unit["style"] == "doc":
        return bool(files) and sum(uses(found, unit) for found in files) * 2 >= len(files)
    return uses([u for found in files for u in found], unit)


def removed(old, new, path):
    """Counts the comments of the old text that the new text does not have."""
    return Counter(map(key, units(old, path))) - Counter(map(key, units(new, path)))


def unexpected(old, new, path, related=tuple, moved=None):
    """Returns the span of each new comment that does not follow the file.

    related returns the texts of the files near a new file. moved counts the comments
    that the same change removes from other files.
    """
    if GENERATED.search(new[:1000]):
        return []
    state = []

    def published():
        if not state:
            state.append(is_published(path))
        return state[0]

    before = units(old, path)
    kept = Counter(map(key, before)) + (moved or Counter())
    fresh = []
    for unit in units(new, path, published):
        if kept[key(unit)] > 0:
            kept[key(unit)] -= 1
        else:
            fresh.append(unit)
    gone = [u for u in before if kept[key(u)] > 0]
    out = []
    for unit in fresh:
        edited = next((u for u in gone if edits(u, unit)), None)
        if edited:
            gone.remove(edited)
        elif not follows(before if old else None, unit, path, related):
            out.append((unit["start"], unit["end"]))
    return out
