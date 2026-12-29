"""Render hook findings in the oxlint (miette) report format.

diagnostic(...) and at(...) build a finding, and report(...) formats a list of them.
"""

import os
import sys

WIDTH = 100
LEAD = 20
CODES = {
    "error": "38;2;225;80;80;1",
    "label": "38;2;92;157;255;1",
    "underline": "38;2;246;87;248",
    "help": "38;2;106;159;181",
    "dim": "2",
}


def use_color(stream=None):
    stream = stream or sys.stderr
    if os.environ.get("NO_COLOR"):
        return False
    return bool(os.environ.get("FORCE_COLOR")) or stream.isatty()


def diagnostic(rule, message, label, text, line, col, length=1, hint=""):
    return {
        "rule": rule,
        "message": message,
        "label": label,
        "text": text,
        "line": line,
        "col": col,
        "length": max(1, length),
        "help": hint,
    }


def position(text, offset):
    line = text.count("\n", 0, offset) + 1
    return line, offset - (text.rfind("\n", 0, offset) + 1) + 1


def at(rule, message, label, text, start, end, hint=""):
    line, col = position(text, start)
    eol = text.find("\n", start)
    end = min(end, len(text) if eol < 0 else eol)
    return diagnostic(rule, message, label, text, line, col, end - start, hint)


def _span(src, col, length):
    dcol = len(src[: col - 1].expandtabs(4)) + 1
    dlen = max(1, len(src[: col - 1 + length].expandtabs(4)) - dcol + 1)
    full = src.expandtabs(4)
    start = 0 if dcol + dlen - 1 <= WIDTH or len(full) <= WIDTH else max(0, dcol - 1 - LEAD)
    return start, dcol, dlen


def _clip(src, start):
    full = src.expandtabs(4)
    cut = full[start : start + WIDTH]
    head = "…" if start > 0 else ""
    tail = "…" if start + WIDTH < len(full) else ""
    return head + cut + tail


def render(diags, color=None):
    on = use_color() if color is None else color

    def paint(name, text):
        return f"\033[{CODES[name]}m{text}\033[0m" if on else text

    out = []
    for d in diags:
        out.append("")
        lines = d["text"].splitlines() or [""]
        n = min(max(1, d["line"]), len(lines))
        first, last = max(1, n - 1), min(len(lines), n + 1)
        w = len(str(last))
        pad = " " * (w + 2)
        src = lines[n - 1]
        start, dcol, dlen = _span(src, d["col"], d["length"])
        shift = 1 if start > 0 else 0
        dcol = dcol - start + shift
        dlen = max(1, min(dlen, WIDTH - (dcol - 1 - shift)))
        out.append(f"  {paint('error', '×')} {paint('error', d['rule'] + ': ' + d['message'])}")
        out.append(f"{pad}╭─[{paint('label', d['label'])}:{d['line']}:{d['col']}]")
        for i in range(first, last + 1):
            body = _clip(lines[i - 1], start)
            out.append(f" {paint('dim', str(i).rjust(w))} │ {body}")
            if i == n:
                out.append(f"{pad}· {' ' * (dcol - 1)}{paint('underline', '─' * dlen)}")
        out.append(f"{pad}╰────")
        if d["help"]:
            out.append(f"{paint('help', '  help: ')}{d['help']}")
    return "\n".join(out) + "\n" if out else ""


def report(diags, shown=None):
    if shown is None or len(diags) <= shown:
        return render(diags)
    return (
        render(diags[:shown])
        + f"\n  {len(diags) - shown} more findings are not shown. Fix these first, then try again.\n"
    )
