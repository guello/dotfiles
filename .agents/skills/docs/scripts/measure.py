#!/usr/bin/env python3
"""Measure a Markdown doc for people and check its relative links.

Usage:
  measure.py FILE...

For each file, prints the words of prose, the longest paragraph, the line of the first
code block, and each relative link or anchor that does not resolve. Prose is the text
outside code blocks, tables, and HTML. A list item is one paragraph.

A file named README has limits: 600 words of prose, 60 words in a paragraph, and the
first code block before line 40. Other docs have no size limit.
Standard library only. Exit codes: 0 ok, 1 a limit or a link fails, 2 usage.
"""

import os
import re
import sys

PROSE, PARAGRAPH, FIRST = 600, 60, 40
FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})")
ITEM = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+")
LINK = re.compile(r"(?<!!)\[[^\]]*\]\(\s*<?([^)\s>]+)>?[^)]*\)")


def parse(text):
    prose, headings, links = [], [], []
    first, fence, paragraph = 0, None, []
    text = re.sub(r"<!--.*?-->", lambda found: "\n" * found.group(0).count("\n"), text, flags=re.S)

    def close():
        if paragraph:
            prose.append(" ".join(paragraph))
            paragraph.clear()

    for number, line in enumerate(text.split("\n"), 1):
        mark = FENCE.match(line)
        if fence:
            if (
                mark
                and mark.group(1)[0] == fence[0]
                and len(mark.group(1)) >= len(fence)
                and not line.strip().strip("`~")
            ):
                fence = None
            continue
        if mark:
            fence, first = mark.group(1), first or number
            close()
            continue
        links += LINK.findall(re.sub(r"`[^`]*`", "", line))
        stripped = line.strip()
        if not stripped or stripped.startswith("|") or re.fullmatch(r"<[^>]+>", stripped):
            close()
            continue
        if stripped.startswith("#"):
            close()
            headings.append(stripped.lstrip("#").strip())
            continue
        if ITEM.match(line) or stripped.startswith(">"):
            close()
        words = re.sub(r"!\[[^\]]*\]\([^)]*\)|<[^>]+>", " ", stripped)
        words = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", words)
        paragraph.append(ITEM.sub("", words).lstrip("> "))
    close()
    return prose, headings, links, first


def slugs(headings):
    seen, found = {}, set()
    for heading in headings:
        text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading)
        slug = re.sub(r"[^\w\- ]", "", text.replace("`", "").lower()).replace(" ", "-")
        count = seen.get(slug, 0)
        seen[slug] = count + 1
        found.add(slug if not count else f"{slug}-{count}")
    return found


def broken(path, headings, links):
    folder, failed = os.path.dirname(os.path.abspath(path)), []
    for link in links:
        if re.match(r"[a-z][a-z0-9+.-]*:|//", link, flags=re.I):
            continue
        target, _, anchor = link.partition("#")
        file = os.path.normpath(os.path.join(folder, target.split("?")[0])) if target else os.path.abspath(path)
        if not os.path.exists(file):
            failed.append(link)
        elif anchor and file.lower().endswith((".md", ".mdx")):
            targets = (
                slugs(headings)
                if not target
                else slugs(parse(open(file, encoding="utf-8", errors="replace").read())[1])
            )
            if anchor.lower() not in targets:
                failed.append(link)
    return failed


def measure(path):
    prose, headings, links, first = parse(open(path, encoding="utf-8", errors="replace").read())
    words = sum(len(part.split()) for part in prose)
    longest = max(prose, key=lambda part: len(part.split()), default="")
    limited = os.path.basename(path).lower().startswith("readme")
    rows = [
        ("prose words", words, PROSE, words > PROSE),
        ("longest paragraph", len(longest.split()), PARAGRAPH, len(longest.split()) > PARAGRAPH),
        ("first code block", f"line {first}" if first else "none", f"line {FIRST}", first > FIRST),
    ]
    failed = False
    print(path)
    for name, value, limit, over in rows:
        state = ("FAIL" if over else "ok") if limited else ""
        failed |= limited and over
        print(f"  {name:<18} {value!s:<9} " + (f"limit {limit}  {state}" if limited else ""))
    if limited and len(longest.split()) > PARAGRAPH:
        print(f"    longest: {longest[:90]}...")
    bad = broken(path, headings, links)
    print(f"  {'relative links':<18} {'ok' if not bad else 'FAIL'}")
    for link in bad:
        print(f"    does not resolve: {link}")
    return failed or bool(bad)


def main():
    paths = sys.argv[1:]
    if not paths or paths[0] in ("-h", "--help"):
        print(__doc__.strip())
        sys.exit(0 if paths else 2)
    failed = False
    for path in paths:
        if not os.path.isfile(path):
            print(f"measure.py: no such file: {path}", file=sys.stderr)
            sys.exit(2)
        failed |= measure(path)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
