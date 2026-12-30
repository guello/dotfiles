#!/usr/bin/env python3
#
# Check if project names are free on GitHub, npm, other registries, and domains.
# Usage: python3 name_check.py <name>... [--more] [--domains [<tld>,...]]

import argparse
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from itertools import product
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

FREE, TAKEN, REFUSED, UNKNOWN, SKIPPED = "free", "taken", "refused", "unknown", "-"
COLORS = {FREE: "32", TAKEN: "31", REFUSED: "33"}
LEGEND = """free     no entry found, but only a registration proves that the name is free
taken    an entry exists
refused  no entry exists, but a rule of the platform stops the name: its length or characters,
         an npm package with the same letters, or a GitHub account of the same name for an App
unknown  no answer, because of an error or a rate limit
-        not checked, because the GitHub or npm name of a long list is not free"""
NPM = "https://registry.npmjs.org"
LONG_LIST = 5
TIMEOUT = 15


class Unknown(Exception):
    pass


class Lane:
    """Limit the requests to one service: how many at once, and how often after a first burst."""

    def __init__(self, at_once=4, interval=0.0, burst=1):
        self.slots = threading.Semaphore(at_once)
        self.lock = threading.Lock()
        self.interval, self.burst, self.due = interval, burst, 0.0
        self.paused_until, self.pauses, self.blocked = 0.0, 0, False

    def wait(self):
        with self.lock:
            now = time.monotonic()
            self.due = max(self.due, now) + self.interval
            delay = max(self.due - self.interval * self.burst, self.paused_until) - now
        if delay > 0:
            time.sleep(delay)

    def pause(self, seconds):
        """Hold all requests after a rate limit, and stop the lane at the third one."""
        with self.lock:
            now = time.monotonic()
            if now >= self.paused_until:
                self.pauses += 1
                self.paused_until = now + seconds
            self.blocked = self.blocked or self.pauses > 2 or seconds > 60


LANES = {
    "github": Lane(4),
    "npm": Lane(6, 0.1, burst=30),
    "npm-search": Lane(2, 0.5, burst=6),
    "npm-org": Lane(1, 4, burst=4),
    "crates": Lane(1, 1),
    "whois": Lane(1, 1, burst=2),
}
RDAP_LANES = {}
LANES_LOCK = threading.Lock()


def lane_for(key):
    with LANES_LOCK:
        if key.startswith("rdap:"):
            return RDAP_LANES.setdefault(key, Lane(2, 0.6, burst=4))
        return LANES.setdefault(key, Lane())


def fetch(url, key, method="GET", headers=None):
    lane = lane_for(key)
    request = Request(url, method=method, headers={"User-Agent": "name-check/1.0", **(headers or {})})
    with lane.slots:
        for _ in range(4):
            if lane.blocked:
                raise Unknown("rate limited")
            lane.wait()
            try:
                with urlopen(request, timeout=TIMEOUT) as response:
                    return response.status, response.read()
            except HTTPError as error:
                if error.code != 429:
                    return error.code, error.read()
                pause = error.headers.get("Retry-After", "")
                lane.pause(max(5, int(pause)) if pause.isdigit() else 10)
            except (URLError, OSError) as error:
                raise Unknown(str(getattr(error, "reason", error)) or "no connection")
    raise Unknown("rate limited")


def by_status(url, key, method="GET"):
    status, _ = fetch(url, key, method)
    if status == 200:
        return TAKEN
    if status == 404:
        return FREE
    raise Unknown(f"HTTP {status}")


GITHUB_NAME = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
gh_works = shutil.which("gh") is not None


def github_user(login):
    global gh_works
    path = "users/" + quote(login, safe="")
    if gh_works:
        lane = lane_for("github")
        with lane.slots:
            try:
                run = subprocess.run(
                    ["gh", "api", path, "--silent"],
                    check=False,
                    capture_output=True,
                    text=True,
                    timeout=TIMEOUT,
                )
            except subprocess.TimeoutExpired:
                raise Unknown("timed out")
        if run.returncode == 0:
            return TAKEN
        if "HTTP 404" in run.stderr:
            return FREE
        if "auth login" not in run.stderr and "HTTP 401" not in run.stderr:
            raise Unknown(run.stderr.strip().splitlines()[-1] if run.stderr.strip() else "gh failed")
        gh_works = False
    status, _ = fetch("https://api.github.com/" + path, "github")
    if status in (200, 404):
        return TAKEN if status == 200 else FREE
    raise Unknown("rate limited, sign in with gh" if status == 403 else f"HTTP {status}")


def github_account(name):
    if len(name) > 39 or not GITHUB_NAME.fullmatch(name):
        return REFUSED
    return github_user(name)


def github_bot(name):
    if len(name) > 34 or not GITHUB_NAME.fullmatch(name):
        return REFUSED
    return github_user(name + "[bot]")


def squash(name):
    return re.sub(r"[-_.]", "", name)


def npm_spellings(name):
    """List the likely names that differ from the name only in punctuation."""
    parts = re.split(r"[-_.]+", name)
    if len(parts) == 1:
        found = {f"{name[:i]}-{name[i:]}" for i in range(1, len(name))} if len(name) <= 20 else set()
    else:
        found = {"_".join(parts), ".".join(parts)}
        gaps = len(parts) - 1
        for marks in product(("-", ""), repeat=gaps) if gaps <= 4 else [("-",) * gaps, ("",) * gaps]:
            found.add("".join(part + mark for part, mark in zip(parts, (*marks, ""))))
    return sorted(found - {name})


def has_npm_twin(name, search):
    """Tell if a package differs from the name only in punctuation, which npm refuses."""
    if search and 2 <= len(name) <= 64:
        status, body = fetch(f"{NPM}/-/v1/search?size=50&text={quote(name)}", "npm-search")
        if status != 200:
            raise Unknown(f"search HTTP {status}")
        for item in json.loads(body)["objects"]:
            found = item["package"]["name"]
            if found != name and squash(found) == squash(name):
                return True
    return any(by_status(f"{NPM}/{s}", "npm", "HEAD") == TAKEN for s in npm_spellings(name))


def npm_package(name, search=False):
    if by_status(f"{NPM}/{name}", "npm", "HEAD") == TAKEN:
        return TAKEN
    if len(name) > 214:
        return REFUSED
    if has_npm_twin(name, search):
        return REFUSED
    return FREE


def npm_package_searched(name):
    return npm_package(name, search=True)


def npm_create(name):
    return npm_package("create-" + name)


def npm_org(name):
    return by_status(f"{NPM}/-/org/{name}/package", "npm-org")


def pypi(name):
    return by_status(f"https://pypi.org/pypi/{name}/json", "pypi")


def crates(name):
    if not re.fullmatch(r"[a-z][a-z0-9_-]{0,63}", name):
        return REFUSED
    return by_status(f"https://crates.io/api/v1/crates/{name}", "crates")


def docker(name):
    if not re.fullmatch(r"[a-z0-9]{4,30}", name):
        return REFUSED
    if by_status(f"https://hub.docker.com/v2/repositories/library/{name}/", "docker") == TAKEN:
        return TAKEN
    return by_status(f"https://hub.docker.com/v2/orgs/{name}", "docker")


def homebrew(name):
    for kind in ("formula", "cask"):
        if by_status(f"https://formulae.brew.sh/api/{kind}/{name}.json", "homebrew") == TAKEN:
            return TAKEN
    return FREE


def jsr(name):
    status, _ = fetch(f"https://api.jsr.io/scopes/{name}", "jsr")
    if status in (200, 404):
        return TAKEN if status == 200 else FREE
    if status == 400:
        return REFUSED
    raise Unknown(f"HTTP {status}")


def bluesky(name):
    if not re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?", name):
        return REFUSED
    status, body = fetch(
        "https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle"
        f"?handle={name}.bsky.social",
        "bluesky",
    )
    if status == 200:
        return TAKEN
    if status == 400 and b"Unable to resolve handle" in body:
        return FREE
    raise Unknown(f"HTTP {status}")


def whois(server, query):
    lane = lane_for("whois")
    with lane.slots:
        lane.wait()
        try:
            with socket.create_connection((server, 43), timeout=TIMEOUT) as link:
                link.sendall(f"{query}\r\n".encode())
                with link.makefile("rb") as reply:
                    return reply.read().decode(errors="replace")
        except OSError as error:
            raise Unknown(f"{server}: {error}")


class Domains:
    """Find the RDAP or WHOIS server of a TLD once, then ask it about each domain."""

    def __init__(self):
        self.lock = threading.Lock()
        self.rdap = None
        self.whois = {}

    def rdap_server(self, tld):
        with self.lock:
            if self.rdap is None:
                status, body = fetch("https://data.iana.org/rdap/dns.json", "iana")
                if status != 200:
                    raise Unknown(f"IANA HTTP {status}")
                self.rdap = {t: urls[0] for tlds, urls in json.loads(body)["services"] for t in tlds}
            return self.rdap.get(tld)

    def whois_server(self, tld):
        with self.lock:
            if tld not in self.whois:
                found = re.search(r"(?im)^whois:\s*(\S+)", whois("whois.iana.org", tld))
                self.whois[tld] = found.group(1) if found else None
            return self.whois[tld]

    def check(self, name, tld):
        if len(name) > 63 or not re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?", name):
            return REFUSED
        domain = f"{name}.{tld}"
        server = self.rdap_server(tld)
        if server:
            return by_status(f"{server.rstrip('/')}/domain/{domain}", f"rdap:{server}")
        server = self.whois_server(tld)
        if not server:
            raise Unknown(f"no RDAP or WHOIS server for .{tld}")
        text = whois(server, domain)
        if re.search(r"(?im)^\s*(creation date|created|registrar|registry domain id)\s*:", text):
            return TAKEN
        if re.search(r"(?i)not found|no match|no object found|no data found|status:\s*(available|free)", text):
            return FREE
        raise Unknown(f"{server} gave an answer that the script does not know")


CORE = [
    ("github", github_account, "github"),
    ("github app", github_bot, "dependabot"),
    ("npm", npm_package, "express"),
    ("npm create", npm_create, "vite"),
]
ORG = ("npm org", npm_org, "babel")
MORE = [
    ("pypi", pypi, "requests"),
    ("crates", crates, "serde"),
    ("docker", docker, "grafana"),
    ("homebrew", homebrew, "wget"),
    ("jsr", jsr, "std"),
    ("bluesky", bluesky, None),
]


def attempt(check, name):
    try:
        return check(name)
    except (Unknown, ValueError, KeyError, TypeError):
        return UNKNOWN


def run_checks(columns, names, results):
    """Check each name in each column, and distrust a column that misses a name known to exist."""
    jobs = {}
    done = 0
    with ThreadPoolExecutor(16) as pool:
        for label, check, control in columns:
            if control and names:
                jobs[pool.submit(attempt, check, control)] = (None, label)
            for name in names:
                jobs[pool.submit(attempt, check, name)] = (name, label)
        broken = set()
        for job in as_completed(jobs):
            name, label = jobs[job]
            if name is None:
                if job.result() == FREE:
                    broken.add(label)
            else:
                results[name][label] = job.result()
            done += 1
            if sys.stderr.isatty():
                print(f"\r{done}/{len(jobs)} checks", end="", file=sys.stderr, flush=True)
    if sys.stderr.isatty():
        print("\r\033[K", end="", file=sys.stderr, flush=True)
    for label in broken:
        for name in names:
            results[name][label] = UNKNOWN


def paint(text, code):
    if not code or not sys.stdout.isatty() or os.environ.get("NO_COLOR"):
        return text
    return f"\033[{code}m{text}\033[0m"


def show(results, labels):
    ranked = sorted(results, key=lambda name: sum(results[name][label] != FREE for label in labels))
    first = max(map(len, ranked))
    widths = [max(len(label), len(REFUSED)) for label in labels]
    header = [paint(label.ljust(width), "1") for label, width in zip(labels, widths)]
    print("  ".join([" " * first, *header]).rstrip())
    for name in ranked:
        row = [results[name][label] for label in labels]
        cells = [paint(status.ljust(width), COLORS.get(status)) for status, width in zip(row, widths)]
        print("  ".join([paint(name.ljust(first), "1"), *cells]).rstrip())


def parse_arguments():
    parser = argparse.ArgumentParser(
        prog="name-check",
        usage="name-check <name>... [--more] [--domains [<tld>,...]]",
        description="Check if project names are free: the GitHub account and App bot, "
        "the npm package, the create- package, and the npm organization or user.",
        epilog=f"Results:\n{LEGEND}",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("names", nargs="*", metavar="<name>", help="a name, or - to read a list from stdin")
    parser.add_argument(
        "--more",
        action="store_true",
        help="also check PyPI, crates.io, Docker Hub, Homebrew, JSR, and Bluesky",
    )
    parser.add_argument(
        "--domains", nargs="?", const="com,dev", metavar="<tld>,...", help="also check domains (default: com,dev)"
    )
    options = parser.parse_args()
    if options.names in ([], ["help"]) and not options.more and options.domains is None:
        parser.print_help()
        sys.exit(0)

    names = []
    for name in options.names:
        names += sys.stdin.read().split() if name == "-" else [name]
    names = list(dict.fromkeys(name.lower() for name in names))
    if not names:
        parser.error("no name given, put the names before --domains")
    for name in names:
        if not re.fullmatch(r"[a-z0-9][a-z0-9._-]*", name):
            parser.error(f"not a project name: {name}")
    tlds = [tld.strip(". ").lower() for tld in (options.domains or "").split(",")]
    tlds = list(dict.fromkeys(filter(None, tlds)))
    for tld in tlds:
        if not re.fullmatch(r"[a-z0-9-]+", tld):
            parser.error(f"not a TLD: {tld}")
    return names, options.more, tlds


def main():
    names, more, tlds = parse_arguments()
    domains = Domains()
    columns = CORE + (MORE if more else [])
    if len(names) <= LONG_LIST:
        columns[2] = ("npm", npm_package_searched, "express")
    columns += [(f".{tld}", lambda name, tld=tld: domains.check(name, tld), None) for tld in tlds]
    results = {name: {} for name in names}
    run_checks(columns, names, results)
    for row in results.values():
        if row["github"] == TAKEN and row["github app"] == FREE:
            row["github app"] = REFUSED

    wanted = names
    if len(names) > LONG_LIST:
        wanted = [n for n in names if all(results[n][k] not in (TAKEN, REFUSED) for k in ("github", "npm"))]
        for name in set(names) - set(wanted):
            results[name][ORG[0]] = SKIPPED
    run_checks([ORG], wanted, results)

    labels = [column[0] for column in columns]
    labels.insert(labels.index("npm") + 1, ORG[0])
    show(results, labels)
    return 2 if any(UNKNOWN in row.values() for row in results.values()) else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        os._exit(130)
