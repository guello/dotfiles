# name-check plugin

Checks if project names are free on GitHub, npm, other registries, social networks, and domains.

```zsh
plugins=(... name-check)
```

The plugin requires `python3`, version 3.9 or later. It sends most checks at once with `curl`, and falls back to one request for each check without it. It uses [`gh`](https://cli.github.com) for the GitHub requests when you are signed in, because GitHub permits only 60 requests an hour without an account.

## Usage

| Command                                | Description                               |
| -------------------------------------- | ----------------------------------------- |
| `name-check <name>...`                 | Run the default checks                    |
| `name-check <name>... --only <checks>` | Run only the given checks                 |
| `name-check <name>... --add <checks>`  | Run the given checks and the default ones |
| `name-check <name>... --skip <checks>` | Leave out the given checks                |
| `name-check <name>... --all`           | Run all checks except domains             |
| `name-check -`                         | Read the names from the standard input    |
| `name-check`, `-h`, or `--help`        | Show the help                             |

`<checks>` is a comma-separated list. Each check looks for one exact name:

| Check                                  | Name                  | Default |
| -------------------------------------- | --------------------- | ------- |
| `github`                               | `@<name>`             | Yes     |
| `github-app`                           | `@<name>[bot]`        | Yes     |
| `npm`                                  | `<name>`              | Yes     |
| `npm-create`                           | `create-<name>`       | Yes     |
| `npm-org`                              | `@<name>`             | No      |
| `pypi`, `crates`, `docker`, `homebrew` | `<name>`              | No      |
| `jsr`                                  | `@<name>`             | No      |
| `bluesky`                              | `@<name>.bsky.social` | No      |
| `x`, `instagram`                       | `@<name>`             | No      |
| `.com`, `.dev`, or a different TLD     | `<name>.<tld>`        | No      |

You can use `--all`, `--add`, and `--skip` together. The script applies `--skip` last. You cannot use `--only` with the other options.

## Results

| Result                  | Color  | Meaning                                                                                         |
| ----------------------- | ------ | ----------------------------------------------------------------------------------------------- |
| `free`                  | Green  | No entry found, but only a registration proves that the name is free                            |
| `taken`                 | Red    | An entry exists                                                                                 |
| `too short`, `too long` | Red    | The platform does not permit the length of the name                                             |
| `invalid`               | Red    | The platform does not permit the characters of the name                                         |
| `too similar`           | Red    | npm has a package with the same letters                                                         |
| `reserved`              | Red    | Only the owner of the GitHub account with this name can use it for an App, or X blocks the name |
| `unknown`               | Yellow | No answer, because of an error or a rate limit                                                  |
| `-`                     | None   | Not checked, see the `npm-org` limit below                                                      |

In a terminal, the results have colors. Set `NO_COLOR` to turn the colors off.

Some results also have a link in a terminal:

- `taken` opens the entry.
- `too similar` opens the package with the same letters. Without links, such as in a pipe, the result shows the name of the package: `too similar (<name>)`.
- `reserved` opens the GitHub account with the same name. It has no link for X.
- `unknown` opens the page of the name, so that you can look yourself.

The exit status is 0 when each check gave an answer, also when you cannot use a name. It is 2 when the table is complete but a result is `unknown`, and also when the arguments are not correct.

A run of more than 2 seconds shows its progress on the standard error, in one live line in a terminal. In other cases, it prints a line each 15 seconds.

npm limits the `npm-org` check: it answers a few names at once, then only a few each minute. It then waits about one minute, and after three stops, the other names are `unknown`. In a list of more than 5 names, it does not check a name that is not free on GitHub or npm. The result of such a name is `-`.

The npm package check of a list of more than 5 names omits the npm search, so check your final choice alone.

X and Instagram do not permit hyphens. Their checks use public pages that can change, and a page that the script does not know gives `unknown`.

## Examples

```zsh
name-check my-tool                          # check one name
name-check my-tool other-tool               # compare two names, the best one first
name-check my{-,_,}tool --add docker,x      # compare my-tool, my_tool, and mytool
name-check my-tool --add npm-org,.com       # also check the npm organization and a domain
name-check my-tool --only .com,.io          # check only two domains
name-check my-tool --all --skip npm-org     # check all platforms without the slow npm check
name-check - < names.txt                    # check a list
```
