---
name: social-reader
description: "Reads and searches posts, replies, and transcripts on X, Bluesky, Hacker News, GitHub, Stack Exchange, Discourse, and YouTube. Use for their links or to find reports on a tool, bug, or release."
---

# Social reader

Fetch tools get a login wall, a summary, or nothing from most of these sites. The script prints the full text, including the replies.

```bash
python3 <skill-dir>/scripts/social_reader.py read "<url>" ["<url>" ...]
python3 <skill-dir>/scripts/social_reader.py search <hn|stackexchange|github|discourse|youtube> "<query>"
```

- The total output is capped at 24,000 characters and reports when something is left out. Raise `--replies` or `--max-chars` and do not pipe it through `head`.
- `social_reader.py search hn "<url>"` finds the Hacker News threads about a link.
- `read` accepts a topic link (`/t/<slug>/<id>`) from any Discourse forum, not only from known hosts.
- When a site refuses access, as Reddit does, ask the user to paste the text. Do not use mirrors, archives, proxies, or login cookies.
- Without a shell, fetch `https://api.fxtwitter.com/2/conversation/<id>` for a post on X and its replies.
