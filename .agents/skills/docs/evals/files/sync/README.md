# feed-sync

Copies the items of an RSS feed into a JSON file. A GitHub Actions workflow runs it each hour and commits the result.

## Usage

The script needs Python 3.10 or newer and uses only the standard library.

```sh
FEED_URL=https://example.com/feed.xml python sync.py
```

The script writes `feed.json` in the current folder and prints the number of items.

## Configuration

| Variable       | Default     | Description                      |
| -------------- | ----------- | -------------------------------- |
| `FEED_URL`     | none        | URL of the RSS feed. Required.   |
| `FEED_API_KEY` | none        | Bearer token for a private feed. |
| `FEED_LIMIT`   | `50`        | Maximum number of items to keep. |
| `OUTPUT_PATH`  | `feed.json` | Path of the JSON file.           |

## Schedule

The workflow in `.github/workflows/sync.yml` runs at minute 0 of each hour. GitHub can delay it by several minutes when the load is high, so do not expect the file at an exact time. When the feed is unreachable, the script exits with a Python traceback and the workflow run fails. GitHub then sends its usual failure email to the person who last changed the workflow. That email is the only alert. The next hourly run tries again with no backoff. The workflow commits `feed.json` only when its content changed, with the message `chore: update feed`. To use the workflow in your repository, add the variable `FEED_URL` under Settings > Secrets and variables > Actions. Add the secret for a private feed in the same place.
