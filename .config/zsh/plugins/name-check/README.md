# name-check plugin

Checks if project names are free on GitHub, npm, other registries, and domains.

```zsh
plugins=(... name-check)
```

The plugin requires `python3`, version 3.9 or later. It uses [`gh`](https://cli.github.com) for the GitHub requests when you are signed in, because GitHub permits only 60 requests an hour without an account.

## Usage

| Command                                | Description                                                                                                    |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `name-check <name>...`                 | Check the GitHub account and App bot, the npm package, the `create-` package, and the npm organization or user |
| `name-check <name>... --more`          | Also check PyPI, crates.io, Docker Hub, Homebrew, JSR, and Bluesky                                             |
| `name-check <name>... --domains`       | Also check the `.com` and `.dev` domains                                                                       |
| `name-check <name>... --domains io,sh` | Also check the domains of the given TLDs                                                                       |
| `name-check -`                         | Read the names from the standard input                                                                         |

## Results

| Result    | Meaning                                                              |
| --------- | -------------------------------------------------------------------- |
| `free`    | No entry found, but only a registration proves that the name is free |
| `taken`   | An entry exists                                                      |
| `refused` | No entry exists, but a rule of the platform stops the name           |
| `unknown` | No answer, because of an error or a rate limit                       |

A name is `refused` in these cases:

- Its length or characters are not permitted.
- npm has a package with the same letters.
- A GitHub account already has the name of the App.

In a terminal, the results have colors. Set `NO_COLOR` to turn them off. The exit status is 2 when a result is `unknown`.

The npm organization check permits about one name each 4 seconds. For a list of more than 5 names, it checks only the names that are free on GitHub and npm. It shows `-` for the others. The npm package check of such a list also omits the npm search, so check your final choice alone.

## Examples

```zsh
name-check my-tool                          # check one name
name-check my-tool other-tool               # compare two names, the best one first
name-check my-tool --more --domains io,dev  # check all platforms and two domains
name-check - < names.txt                    # check a list
```
