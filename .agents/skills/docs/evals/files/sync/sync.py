import json
import os
import sys
import urllib.request
import xml.etree.ElementTree as ET


def main():
    url = os.environ.get("FEED_URL")
    if not url:
        print("feed-sync: set FEED_URL", file=sys.stderr)
        return 2
    request = urllib.request.Request(url)
    token = os.environ.get("FEED_TOKEN")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=30) as response:
        root = ET.fromstring(response.read())
    items = [
        {"title": item.findtext("title"), "link": item.findtext("link"), "date": item.findtext("pubDate")}
        for item in root.iter("item")
    ]
    limit = int(os.environ.get("FEED_LIMIT", "50"))
    path = os.environ.get("OUTPUT_PATH", "feed.json")
    with open(path, "w", encoding="utf-8") as file:
        json.dump(items[:limit], file, indent=2)
    print(f"feed-sync: wrote {min(len(items), limit)} items to {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
