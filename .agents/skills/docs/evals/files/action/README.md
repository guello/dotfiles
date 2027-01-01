# PR Size Label

PR Size Label is a fast, lightweight, and powerful GitHub Action that makes code review easier for your whole team. It adds a size label to each pull request from the number of changed lines. Reviewers can then see at a glance how much work a pull request is.

## Why this action

Large pull requests are hard to review. Many studies show that reviewers find fewer defects when a change is large. A size label is a simple and effective signal. It helps a team to keep its pull requests small, and it helps reviewers to plan their time. This action gives you that signal with no configuration and no dependencies.

## Features

- Simple setup: one step in one workflow.
- Zero dependencies: the action uses only the Node.js standard library.
- Fast: a typical run takes less than two seconds.
- Flexible: you can set the thresholds and the label prefix.
- Safe: the action reads only the pull request and its labels.
- Robust: the action validates its inputs before it calls the API.

## Table of contents

- [Why this action](#why-this-action)
- [Features](#features)
- [How it works](#how-it-works)
- [Usage](#usage)
- [Inputs](#inputs)
- [Outputs](#outputs)
- [Environment variables](#environment-variables)
- [Limits](#limits)
- [Troubleshooting](#troubleshooting)
- [FAQ](#faq)
- [Versioning](#versioning)
- [Roadmap](#roadmap)
- [Development](#development)

## How it works

The action runs these steps in order:

1. It reads the event payload from the file that `GITHUB_EVENT_PATH` names.
2. It stops with a log message when the payload has no `pull_request` object.
3. It reads the inputs from the `INPUT_*` environment variables and converts the thresholds to numbers.
4. It checks that both thresholds are integers and that `small-max` is less than `large-min`.
5. It adds the `additions` and `deletions` fields of the pull request to get the number of changed lines.
6. It compares that number with the thresholds to get the size: `small`, `medium`, or `large`.
7. It requests the first 100 labels of the pull request from the REST API.
8. It removes each label that starts with the prefix and is not the new size label.
9. It adds the new size label when the pull request does not have it.
10. It appends the `size` and `lines` outputs to the file that `GITHUB_OUTPUT` names.

Each request uses the `fetch` function of Node.js with a bearer token. The action sends the `application/vnd.github+json` accept header. A response with status 204 has no body, so the action does not parse it.

## Usage

Add this step to a workflow that runs on pull requests:

```yaml
- uses: example/pr-size-label@v1
```

The job needs permission to write pull requests. A complete workflow can look like this:

```yaml
name: Label pull request size

on:
  pull_request:

permissions: {}

jobs:
  size:
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write
    steps:
      - uses: example/pr-size-label@v1
        with:
          small-max: 30
          large-min: 400
```

## Inputs

| Input       | Default               | Description                                              |
| ----------- | --------------------- | -------------------------------------------------------- |
| `token`     | `${{ github.token }}` | Token that reads the pull request and writes its labels. |
| `small-max` | `100`                 | Largest number of changed lines for the `small` label.   |
| `large-min` | `500`                 | Smallest number of changed lines for the `large` label.  |
| `prefix`    | `size/`               | Prefix of the label names.                               |

All inputs are optional. The defaults work well for most teams.

## Outputs

| Output  | Description                                                  |
| ------- | ------------------------------------------------------------ |
| `size`  | The size of the pull request, `small`, `medium`, or `large`. |
| `lines` | The number of added and deleted lines.                       |

## Environment variables

The action reads these variables. The runner sets all of them, so you do not need to set them.

| Variable            | Use                                                    |
| ------------------- | ------------------------------------------------------ |
| `GITHUB_EVENT_PATH` | Path of the file with the event payload.               |
| `GITHUB_REPOSITORY` | Owner and name of the repository.                      |
| `GITHUB_API_URL`    | Base URL of the REST API. The default is `github.com`. |
| `GITHUB_OUTPUT`     | Path of the file for the outputs.                      |

## Limits

- The action counts added and deleted lines. It does not count changed files.
- The action reads only the first 100 labels of a pull request.
- The action does not retry a failed request.
- The action does not ignore generated files, lock files, or vendored code.
- The action does not create a comment on the pull request.
- The action does not support more than three sizes.
- The action does not run on a `push` event. It logs a message and stops.
- GitHub creates a label that does not exist with a default grey color.
- A pull request from a fork gets a read-only token, so the action fails there with status 403.

## Troubleshooting

When the action fails with status 403, the token cannot write labels. Check the `permissions` block of the job. When the action fails with status 404, the repository or the pull request does not exist for the token. When the action fails with a message about integers, check the values of `small-max` and `large-min`. When the label does not appear, check that the workflow runs on the `pull_request` event. You can find the full error message in the log of the step.

## FAQ

**Can I use other label names?** You can change the prefix. You cannot change the three size names.

**Does the action work with GitHub Enterprise Server?** It uses `GITHUB_API_URL`, so it can work. It is not tested there.

**Does the action need a checkout step?** No. The action reads the event payload and calls the API.

**Is the action fast?** Yes. It makes at most four requests.

## Versioning

This project follows Semantic Versioning. The `v1` tag always points to the newest release of version 1. Pin the action to a full commit SHA when your security policy needs it. A breaking change gets a new major version and a new major tag. You can find the notes of each release on the Releases page.

## Roadmap

- Support for more than three sizes.
- An option to ignore files by pattern.
- A comment with a summary of the change.

Contributions for these items are welcome.

## Development

The action is one file, `index.js`, with no build step and no dependencies. Run `npm run check` to check the syntax. To test a change, push a branch, and use that branch name after the `@` in a test workflow. Please open an issue before you start a large change. Please keep the code free of dependencies, because the action must start fast.
