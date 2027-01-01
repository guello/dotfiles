import argparse
import re
import sys

START, END = "<!-- toc -->", "<!-- /toc -->"
HEADING = re.compile(r"^(#{2,6})\s+(.+?)\s*$")


def slug(title):
    return re.sub(r"[^\w\- ]", "", title.lower()).replace(" ", "-")


def toc(lines, depth):
    rows, fence = [], False
    for line in lines:
        if line.startswith("```"):
            fence = not fence
        found = None if fence else HEADING.match(line)
        if found and len(found.group(1)) <= depth:
            indent = "  " * (len(found.group(1)) - 2)
            rows.append(f"{indent}- [{found.group(2)}](#{slug(found.group(2))})")
    return rows


def main():
    parser = argparse.ArgumentParser(prog="mdtoc", description="Print or update the table of contents of a Markdown file.")
    parser.add_argument("file")
    parser.add_argument("--max-depth", type=int, default=3, choices=range(2, 7), metavar="N", help="deepest heading level to list, 2 to 6 (default: 3)")
    parser.add_argument("--write", action="store_true", help="replace the text between the toc markers in the file")
    args = parser.parse_args()
    try:
        with open(args.file, encoding="utf-8") as file:
            text = file.read()
    except OSError as error:
        print(f"mdtoc: {error.strerror}: {args.file}", file=sys.stderr)
        return 1
    rows = toc(text.split("\n"), args.max_depth)
    if not args.write:
        print("\n".join(rows))
        return 0
    if START not in text or END not in text:
        print(f"mdtoc: no {START} and {END} markers in {args.file}", file=sys.stderr)
        return 1
    head, rest = text.split(START, 1)
    tail = rest.split(END, 1)[1]
    body = "\n".join(rows)
    with open(args.file, "w", encoding="utf-8") as file:
        file.write(f"{head}{START}\n{body}\n{END}{tail}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
