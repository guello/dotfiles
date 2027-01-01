#!/usr/bin/env python3
#
# Check if project names are free on GitHub, npm, other registries, social networks, and domains.
# Usage: python3 name_check.py <name>... [--only <checks> | [--all] [--add <checks>] [--skip <checks>]]

import argparse
import http.client
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor
from functools import partial
from itertools import product
from queue import Empty, SimpleQueue
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, getproxies, urlopen

FREE, TAKEN, REFUSED, UNKNOWN, SKIPPED = "free", "taken", "refused", "unknown", "-"
SPECIAL_PAGES = {}
REASONS = {}
COLORS = {FREE: "32", TAKEN: "31", REFUSED: "31", UNKNOWN: "33"}
NPM = "https://registry.npmjs.org"
LONG_LIST = 5
PROXY = getproxies().get("https")
KEPT = {}
LOOKUPS = ThreadPoolExecutor(16)
ACCOUNTS = {}
ANSWERS = {}
TIMEOUT = 15


class Unknown(Exception):
    pass


class Refused(Exception):
    """A rule of the platform that stops a name, with the entry that causes it, if there is one."""

    def __init__(self, reason, page="", detail=""):
        super().__init__(reason)
        self.reason, self.page, self.detail = reason, page, detail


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
                self.pauses += seconds > 5
                self.paused_until = now + seconds
            self.blocked = self.blocked or self.pauses > 2 or seconds > 60


LANES = {
    "github": Lane(10),
    "npm": Lane(8),
    "npm-search": Lane(6, 0.5, burst=6),
    "npm-org": Lane(6),
    "crates": Lane(6),
    "x": Lane(6, 0.5, burst=12),
    "instagram": Lane(4, 1, burst=6),
}
LANES_LOCK = threading.Lock()


def lane_for(key):
    with LANES_LOCK:
        if key.startswith("whois:"):
            return LANES.setdefault(key, Lane(2, 1, burst=4))
        if key.startswith("rdap:"):
            return LANES.setdefault(key, Lane(4, 0.6, burst=6))
        return LANES.setdefault(key, Lane(6))


def send_kept(request):
    """Reuse the open connections to a host, because a new connection takes longer than the answer."""
    links = KEPT.setdefault(request.host, [])
    try:
        link = links.pop()
    except IndexError:
        link = http.client.HTTPSConnection(request.host, timeout=TIMEOUT)
    for retry in (True, False):
        try:
            link.request(request.get_method(), request.selector, headers=request.headers)
            response = link.getresponse()
            answer = response.status, response.headers, response.read()
            links.append(link)
            return answer
        except (http.client.HTTPException, OSError) as error:
            link.close()
            if not retry or isinstance(error, TimeoutError):
                raise URLError(error)


def send(request):
    if request.type == "https" and not PROXY:
        answer = send_kept(request)
        if answer[0] not in (301, 302, 303, 307, 308):
            return answer
    try:
        with urlopen(request, timeout=TIMEOUT) as response:
            return response.status, response.headers, response.read()
    except HTTPError as error:
        return error.code, error.headers, error.read()


def fetch(url, key, method="GET", headers=None):
    lane = lane_for(key)
    request = Request(url, method=method, headers={"User-Agent": "name-check/1.0", **(headers or {})})
    with lane.slots:
        for attempt in range(1, 5):
            if lane.blocked:
                raise Unknown("rate limited")
            lane.wait()
            try:
                status, answer, body = send(request)
            except (http.client.HTTPException, OSError) as error:
                raise Unknown(str(getattr(error, "reason", error)) or "no connection")
            if status != 429:
                return status, body
            pause = answer.get("Retry-After", "")
            lane.pause(max(attempt, int(pause)) if pause.isdigit() else 10)
    raise Unknown("rate limited")


def query_addresses(urls):
    """Ask for the status of all the addresses at once, with curl, because Python has no HTTP/2."""
    ANSWERS.update((url, Future()) for url in urls)
    waiting = dict(ANSWERS)

    def run():
        try:
            with subprocess.Popen(
                ["curl", "-qsI", "--parallel", "--parallel-max", "100", "--max-time", str(TIMEOUT)]
                + ["-A", "name-check/1.0", "-w", "%{http_code} %{url_effective}\\n", "-K", "-"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
            ) as curl:
                with curl.stdin:
                    curl.stdin.writelines(f'url = "{url}"\noutput = "/dev/null"\n' for url in waiting)
                for line in curl.stdout:
                    status, url = line.split()
                    waiting.pop(url).set_result(int(status))
        except (OSError, ValueError, KeyError):
            pass
        finally:
            for answer in waiting.values():
                answer.set_result(0)

    threading.Thread(target=run, daemon=True).start()


def by_status(url, key, method="GET"):
    status = ANSWERS[url].result() if url in ANSWERS else 0
    if status not in (200, 404):
        status, _ = fetch(url, key, method)
    if status == 200:
        return TAKEN
    if status == 404:
        return FREE
    raise Unknown(f"HTTP {status}")


def check_form(name, pattern, longest, shortest=1):
    if len(name) < shortest:
        raise Refused("too short")
    if len(name) > longest:
        raise Refused("too long")
    if not re.fullmatch(pattern, name):
        raise Refused("invalid")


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
            except (OSError, subprocess.TimeoutExpired):
                raise Unknown("gh failed")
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


def github_accounts(logins):
    """Look up many accounts in one query. None means that the query failed."""
    fields = " ".join(f'n{i}: repositoryOwner(login: "{login}") {{ login }}' for i, login in enumerate(logins))
    try:
        run = subprocess.run(
            ["gh", "api", "graphql", "-f", f"query={{ {fields} }}"],
            check=False,
            capture_output=True,
            text=True,
            timeout=TIMEOUT,
        )
        answer = json.loads(run.stdout)
        if "errors" in answer:
            return None
        data = answer["data"]
        return {login: TAKEN if data[f"n{i}"] else FREE for i, login in enumerate(logins)}
    except (OSError, subprocess.TimeoutExpired, ValueError, KeyError, TypeError):
        return None


def query_accounts(names):
    logins = [name for name in names if len(name) <= 39 and GITHUB_NAME.fullmatch(name)]
    for start in range(0, len(logins), 100):
        group = logins[start : start + 100]
        ACCOUNTS.update(dict.fromkeys(group, LOOKUPS.submit(github_accounts, group)))


def github_account(name):
    check_form(name, GITHUB_NAME, 39)
    found = ACCOUNTS[name].result() if name in ACCOUNTS else None
    return found[name] if found else github_user(name)


def github_bot(name):
    check_form(name, GITHUB_NAME, 34)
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


def npm_urls(name):
    return [f"{NPM}/{spelling}" for spelling in (name, *npm_spellings(name))]


def npm_create_urls(name):
    full = "create-" + name
    return list(dict.fromkeys([*npm_urls(full), *(f"{NPM}/create-{spelling}" for spelling in npm_spellings(name))]))


def npm_search(name):
    """Find a package that differs from the name only in punctuation."""
    status, body = fetch(f"{NPM}/-/v1/search?size=50&text={quote(name)}", "npm-search")
    if status != 200:
        raise Unknown(f"search HTTP {status}")
    found = (item["package"]["name"] for item in json.loads(body)["objects"])
    return next((twin for twin in found if twin != name and squash(twin) == squash(name)), None)


def npm_package(name, search=False, urls_for=npm_urls):
    """Check the package, and the packages with the same letters, which npm refuses."""
    own, *others = urls_for(name)
    if by_status(own, "npm", "HEAD") == TAKEN:
        return TAKEN
    if len(own.rsplit("/", 1)[1]) > 214:
        raise Refused("too long")
    spelled = next((url for url in others if by_status(url, "npm", "HEAD") == TAKEN), None)
    twin = spelled and spelled.rsplit("/", 1)[1]
    if not twin and search and 2 <= len(name) <= 64:
        twin = npm_search(name)
    if twin:
        raise Refused("too similar", PAGES["npm"].format(twin), twin)
    return FREE


def npm_package_searched(name):
    return npm_package(name, search=True)


def npm_create(name):
    return npm_package(name, urls_for=npm_create_urls)


def npm_org(name):
    return by_status(f"{NPM}/-/org/{name}/package", "npm-org")


def pypi_urls(name):
    return [f"https://pypi.org/pypi/{name}/json"]


def crates_urls(name):
    """List the names that crates.io treats as equal, because a hyphen and an underscore are the same."""
    check_form(name, r"[a-z][a-z0-9_-]*", 64)
    parts = re.split(r"[-_]", name)
    gaps = len(parts) - 1
    if gaps > 4:
        return [f"https://crates.io/api/v1/crates/{name}"]
    urls = []
    for marks in product("-_", repeat=gaps):
        crate = "".join(part + mark for part, mark in zip(parts, (*marks, "")))
        folder = {1: "1", 2: "2", 3: f"3/{crate[0]}"}.get(len(crate), f"{crate[:2]}/{crate[2:4]}")
        urls.append(f"https://index.crates.io/{folder}/{crate}")
    return urls


def docker_urls(name):
    check_form(name, r"[a-z0-9]+", 30, shortest=4)
    return [f"https://hub.docker.com/v2/repositories/library/{name}/", f"https://hub.docker.com/v2/orgs/{name}"]


def homebrew_urls(name):
    return [f"https://formulae.brew.sh/api/{kind}/{name}.json" for kind in ("formula", "cask")]


def jsr_urls(name):
    check_form(name, r"[a-z0-9-]+", 20, shortest=2)
    return [f"https://api.jsr.io/scopes/{name}"]


URLS = {
    "npm": npm_urls,
    "npm-create": npm_create_urls,
    "pypi": pypi_urls,
    "crates": crates_urls,
    "docker": docker_urls,
    "homebrew": homebrew_urls,
    "jsr": jsr_urls,
}


def urls_of(label, name):
    try:
        return URLS[label](name) if label in URLS else []
    except Refused:
        return []


def any_taken(label, name):
    urls = URLS[label](name)
    found = next((url for url in urls if by_status(url, label) == TAKEN), None)
    if found and label == "docker" and "/library/" in found:
        SPECIAL_PAGES[label, name] = f"https://hub.docker.com/_/{name}"
    if found and label == "homebrew" and "/cask/" in found:
        SPECIAL_PAGES[label, name] = f"https://formulae.brew.sh/cask/{name}"
    return TAKEN if found else FREE


HOST_LABEL = r"[a-z0-9]([a-z0-9-]*[a-z0-9])?"


def bluesky(name):
    check_form(name, HOST_LABEL, 63)
    status, body = fetch(
        f"https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle={name}.bsky.social",
        "bluesky",
    )
    if status == 200:
        return TAKEN
    if status == 400 and b"Unable to resolve handle" in body:
        return FREE
    raise Unknown(f"HTTP {status}")


def x(name):
    check_form(name, r"[a-z0-9_]+", 15)
    valid = LOOKUPS.submit(fetch, f"https://api.x.com/i/users/username_available.json?username={name}", "x")
    if by_status(f"https://publish.x.com/oembed?url=https://x.com/{name}", "x") == TAKEN:
        return TAKEN
    if len(name) < 5:
        raise Refused("too short")
    status, body = valid.result()
    if status != 200:
        raise Unknown(f"HTTP {status}")
    reason = json.loads(body)["reason"]
    if reason in ("available", "taken"):
        return FREE if reason == "available" else TAKEN
    if "banned_word" in reason:
        raise Refused("reserved")
    if reason in ("invalid_username", "custom_message"):
        raise Refused("invalid")
    raise Unknown(reason)


def instagram(name):
    """Tell the profile page from the error page, because both have the status 200."""
    check_form(name, r"[a-z0-9_]+(\.[a-z0-9_]+)*", 30)
    status, body = fetch(f"https://www.instagram.com/{name}/", "instagram")
    if status == 200 and b'"polaris.profilePage"' in body:
        return TAKEN
    if status == 200 and b"PolarisErrorRoute" in body:
        return FREE
    raise Unknown(f"HTTP {status}")


def whois(server, query):
    lane = lane_for("whois:" + server)
    with lane.slots:
        lane.wait()
        try:
            with socket.create_connection((server, 43), timeout=TIMEOUT) as link:
                link.sendall(f"{query}\r\n".encode())
                with link.makefile("rb") as reply:
                    return reply.read().decode(errors="replace")
        except OSError as error:
            raise Unknown(f"{server}: {error}")


NO_DOMAIN = (
    r"(?im)^(?!.*(limit|exceed|quota|denied|error))"
    r".*(not found|no match|no object found|no data found|status:\s*(available|free))"
)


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
        check_form(name, HOST_LABEL, 63)
        domain = f"{name}.{tld}"
        server = self.rdap_server(tld)
        if server:
            return by_status(f"{server.rstrip('/')}/domain/{domain}", f"rdap:{server}")
        server = self.whois_server(tld)
        if not server:
            raise Unknown(f"no RDAP or WHOIS server for .{tld}")
        text = whois(server, domain)
        if re.search(r"(?im)^\s*((creation date|created|registrar|registry domain id)\s*:|status:\s*connect\b)", text):
            return TAKEN
        if re.search(NO_DOMAIN, text):
            return FREE
        raise Unknown(f"{server} gave an answer that the script does not know")


ORG = "npm-org"
CHECKS = {
    "github": (github_account, "github"),
    "github-app": (github_bot, "dependabot"),
    "npm": (npm_package, "express"),
    "npm-create": (npm_create, "vite"),
    ORG: (npm_org, "babel"),
    "pypi": (partial(any_taken, "pypi"), "requests"),
    "crates": (partial(any_taken, "crates"), "serde"),
    "docker": (partial(any_taken, "docker"), "grafana"),
    "homebrew": (partial(any_taken, "homebrew"), "wget"),
    "jsr": (partial(any_taken, "jsr"), "std"),
    "bluesky": (bluesky, None),
    "x": (x, "github"),
    "instagram": (instagram, "instagram"),
}
PLATFORMS = list(CHECKS)
DEFAULTS = PLATFORMS[:4]
USAGE = """name-check <name>... [--all] [--add <checks>] [--skip <checks>]
       name-check <name>... --only <checks>"""
HELP = f"""Check if project names are free on GitHub, npm, other platforms, and domains.

Usage: {USAGE}

Arguments:
  <name>           name to check, or - to read names from stdin

Options:
  --only <checks>  run only the given checks
  --add <checks>   run the given checks and the default ones
  --skip <checks>  leave out the given checks
  --all            run all checks except domains
  -h, --help       show this help

<checks> is a comma-separated list. Each check looks up this name:

Default checks:
  github           @<name>
  github-app       @<name>[bot]
  npm              <name>
  npm-create       create-<name>

Optional checks:
  npm-org          @<name>
  pypi             <name>
  crates           <name>
  docker           <name>
  homebrew         <name>
  jsr              @<name>
  bluesky          @<name>.bsky.social
  x                @<name>
  instagram        @<name>
  .<tld>           <name>.<tld>, such as .com or .dev

Examples:
  name-check my-tool other-tool
  name-check my{{-,_,}}tool --add docker,x
  name-check my-tool --add pypi,.com
  name-check my-tool --only npm,npm-org
  name-check my-tool --all --skip npm-org

Results:
  free           no entry found, but only a registration proves it
  taken          an entry exists
  too short      the platform needs a longer name
  too long       the platform needs a shorter name
  invalid        the platform does not permit the characters
  too similar    npm has a package with the same letters
  reserved       only the owner of the GitHub account can use it, or X blocks it
  unknown        no answer, because of an error or a rate limit
  -              not checked: {ORG}, in a list of more than {LONG_LIST} names

In a terminal, a result that you cannot use links to the entry that has the name, if there is one.

Exit codes:
  0    each check gave an answer
  2    a result is unknown, or the arguments are not correct
  130  stopped with Ctrl-C
"""


PAGES = {
    "github": "https://github.com/{}",
    "github-app": "https://github.com/apps/{}",
    "npm": "https://www.npmjs.com/package/{}",
    "npm-org": "https://www.npmjs.com/org/{}",
    "npm-create": "https://www.npmjs.com/package/create-{}",
    "pypi": "https://pypi.org/project/{}/",
    "crates": "https://crates.io/crates/{}",
    "docker": "https://hub.docker.com/u/{}",
    "homebrew": "https://formulae.brew.sh/formula/{}",
    "jsr": "https://jsr.io/@{}",
    "bluesky": "https://bsky.app/profile/{}.bsky.social",
    "x": "https://x.com/{}",
    "instagram": "https://www.instagram.com/{}/",
}


def attempt(check, name):
    try:
        return check(name), None
    except Refused as rule:
        return REFUSED, rule
    except (Unknown, ValueError, KeyError, TypeError):
        return UNKNOWN, None


def title(label):
    return label if label.startswith(".") else label.replace("-", " ")


class Progress:
    """Show the open columns of a slow run on stderr: one live line in a terminal, else a line now and then."""

    def __init__(self):
        self.live = sys.stderr.isatty()
        self.every = 0 if self.live else 15
        self.due = time.monotonic() + (2 if self.live else 5)
        self.shown = False

    def show(self, left, total):
        now = time.monotonic()
        waiting = [title(label) for label, count in left.items() if count]
        if now < self.due or not waiting:
            return
        self.due = now + self.every
        checks = total * len(left)
        text = f"check {checks - sum(left.values())}/{checks}, waiting for {', '.join(waiting)}"
        if self.live:
            width = os.get_terminal_size(sys.stderr.fileno()).columns or 80
            text = f"\r\033[K{text[: width - 1]}"
        print(text, end="" if self.live else "\n", file=sys.stderr, flush=True)
        self.shown = self.live

    def clear(self):
        if self.shown:
            print("\r\033[K", end="", file=sys.stderr, flush=True)


def run_checks(columns, names, results, jobs):
    """Check each name in each column, and distrust a column that misses a name known to exist."""
    controls = {}
    for label, check, control in columns:
        pool = ThreadPoolExecutor(16)
        if control:
            controls[pool.submit(attempt, check, control)] = label
        for name in names:
            jobs[name, label] = pool.submit(attempt, check, name)
        pool.shutdown(wait=False)
    left = {label: len(names) for label, _, _ in columns}
    cells = {job: cell for cell, job in jobs.items()}
    progress = Progress()
    finished = SimpleQueue()
    for job in (*controls, *cells):
        job.add_done_callback(finished.put)
    broken = set()
    doubtful = set()
    while any(left.values()) or any(label in doubtful for label in controls.values()):
        try:
            job = finished.get(timeout=1)
        except Empty:
            job = None
        if job:
            status, reason = job.result()
            if job in controls:
                label = controls.pop(job)
                if status == FREE:
                    broken.add(label)
                continue
            name, label = cells[job]
            results[name][label] = status
            REASONS[label, name] = reason
            left[label] -= 1
            if status == FREE:
                doubtful.add(label)
        progress.show(left, len(names))
    progress.clear()
    for label in broken:
        for name in names:
            results[name][label] = UNKNOWN


def paint(text, code):
    if not code or not sys.stdout.isatty() or os.environ.get("NO_COLOR"):
        return text
    return f"\033[{code}m{text}\033[0m"


def page(label, name):
    if label.startswith("."):
        return f"https://{name}{label}"
    return SPECIAL_PAGES.get((label, name)) or PAGES[label].format(name)


def describe(status, label, name):
    """Give the text and the link of a result. Without a link, the text has the name that stops this one."""
    live = sys.stdout.isatty()
    if status == REFUSED:
        rule = REASONS[label, name]
        text, url = rule.reason, rule.page
        if rule.detail and not live:
            text += f" ({rule.detail})"
    else:
        text, url = status, page(label, name) if status in (TAKEN, UNKNOWN) else ""
    return text, url if live else ""


def link(text, url):
    return f"\033]8;;{url}\033\\{text}\033]8;;\033\\" if url else text


def show(results, labels):
    ranked = sorted(results, key=lambda name: sum(results[name][label] != FREE for label in labels))
    first = max(map(len, ["name", *ranked]))
    cells = {(name, label): describe(results[name][label], label, name) for name in ranked for label in labels}
    widths = [max(len(label), *(len(cells[name, label][0]) for name in ranked)) for label in labels]
    titles = ["name", *map(title, labels)]
    header = [paint(text, "1") + " " * (width - len(text)) for text, width in zip(titles, [first, *widths])]
    print("  ".join(header).rstrip())
    for name in ranked:
        row = [name.ljust(first)]
        for label, width in zip(labels, widths):
            text, url = cells[name, label]
            row.append(link(paint(text, COLORS.get(results[name][label])), url) + " " * (width - len(text)))
        print("  ".join(row).rstrip())


def check_list(text):
    values = [value.strip().lower() for value in text.split(",") if value.strip()]
    for value in values:
        if value not in CHECKS and not re.fullmatch(r"\.[a-z0-9-]+", value):
            raise argparse.ArgumentTypeError(
                f"unknown check: {value}\nuse one of: {', '.join(PLATFORMS)}, or a domain such as .com"
            )
    if not values:
        raise argparse.ArgumentTypeError("the list is empty")
    return values


def parse_arguments():
    parser = argparse.ArgumentParser(prog="name-check", usage=USAGE, allow_abbrev=False)
    parser.format_help = lambda: HELP
    parser.add_argument("names", nargs="*")
    for option in ("--only", "--add", "--skip"):
        parser.add_argument(option, action="extend", type=check_list, default=[], metavar="<checks>")
    parser.add_argument("--all", action="store_true")
    if len(sys.argv) == 1:
        parser.print_help()
        sys.exit(0)
    options = parser.parse_intermixed_args()

    if options.only and (options.all or options.add or options.skip):
        parser.error("--only does not permit --all, --add, or --skip")
    wanted = options.only or [*(PLATFORMS if options.all else DEFAULTS), *options.add]
    wanted = [value for value in dict.fromkeys(wanted) if value not in options.skip]
    if not wanted:
        parser.error("--skip leaves nothing to check")
    labels = [label for label in PLATFORMS if label in wanted] + [value for value in wanted if value not in CHECKS]

    names = []
    for name in options.names:
        names += sys.stdin.read().split() if name == "-" else [name]
    names = list(dict.fromkeys(name.lower() for name in names))
    if not names:
        parser.error("no name given")
    for name in names:
        if not re.fullmatch(r"[a-z0-9][a-z0-9._-]*", name):
            parser.error(f"not a project name: {name}")
    return names, labels


def main():
    names, labels = parse_arguments()
    domains = Domains()
    jobs = {}
    checks = dict(CHECKS)

    def npm_org_if_open(name):
        known = [jobs[name, label].result()[0] for label in ("github", "npm") if (name, label) in jobs]
        return SKIPPED if TAKEN in known or REFUSED in known else npm_org(name)

    if len(names) > LONG_LIST:
        checks[ORG] = (npm_org_if_open, CHECKS[ORG][1])
    else:
        checks["npm"] = (npm_package_searched, CHECKS["npm"][1])
    for label in labels:
        if label.startswith("."):
            checks[label] = (lambda name, tld=label[1:]: domains.check(name, tld), None)
    columns = [(label, *checks[label]) for label in labels]
    results = {name: {} for name in names}
    query_addresses(
        url
        for label, _, control in columns
        for name in (*names, *([control] if control else []))
        for url in urls_of(label, name)
    )
    if gh_works and ("github" in labels or "github-app" in labels):
        query_accounts(dict.fromkeys([*names, "github"]))
    run_checks(columns, names, results, jobs)
    for name, row in results.items():
        if row.get("github-app") == FREE:
            account = row.get("github") or attempt(github_account, name)[0]
            if account == TAKEN:
                row["github-app"] = REFUSED
                REASONS["github-app", name] = Refused("reserved", page("github", name))
            elif account == UNKNOWN:
                row["github-app"] = UNKNOWN

    show(results, labels)
    return 2 if any(UNKNOWN in row.values() for row in results.values()) else 0


if __name__ == "__main__":
    try:
        code = main()
        sys.stdout.flush()
    except KeyboardInterrupt:
        code = 130
    os._exit(code)
