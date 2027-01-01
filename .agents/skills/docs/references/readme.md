# README formats

Find the project type, then use its format. Each format lists the sections in order.

## Every README

1. Name, then one sentence that says what it is and who it is for. Use the sentence of the manifest when it is good.
2. What the reader needs before they start, when it can stop them.
3. The shortest path to a first result.
4. The common tasks.
5. Links to the longer docs.
6. Where to get help and how to contribute, when the project accepts it.
7. License, last, when the repository has a license file.

### Size

- `scripts/measure.py` of the skill prints the size limits of a README and tells which one fails.
- The limits count prose. Code blocks and tables do not count, so never cut an example or a lookup table to pass.
- To pass, cut what explains the code, what repeats another section, and what only a rare case needs.
- Never move text to another doc to pass. When a guide that the reader needs does not fit, name it in the report.
- Add a table of contents only above about 100 lines. GitHub already shows an outline.

### Content

- Put only the name, the description, and the requirements before the first example.
- Give one complete example for each main use. The reader can paste it with no other part of the README.
- For a variant of one use, show only the lines that differ, and say where they go.
- Add a badge only when it reports a live state that the reader uses, such as CI or the published version.
- When a contributing guide exists, link to it and write no setup, build, or test steps for contributors.
- With no contributing guide, give contributors only the install command, the check command, and a rule that the checks do not catch.
- Leave out a value that each release changes, such as the current version number.

## Project type

Decide from evidence. When two types match, start with the one whose reader comes first, then add the sections of the other.

| Evidence                                                                 | Type                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------- |
| A manifest that exports code and can be published                        | [Library](#library)                               |
| `bin`, `[project.scripts]`, `cmd/`, an argument parser                   | [Command-line tool](#command-line-tool)           |
| A server or app entry point, `Dockerfile`, migrations                    | [Application or service](#application-or-service) |
| `action.yml`                                                             | [GitHub Action](#github-action)                   |
| Workspaces, or more than one published package                           | [Monorepo](#monorepo)                             |
| UI components, tokens, Storybook                                         | [Design system](#design-system)                   |
| A manifest for a host app: `contributes`, `manifest.json`, `plugin.json` | [Plugin or extension](#plugin-or-extension)       |
| An installer that links or copies files into the home folder             | [Dotfiles](#dotfiles)                             |
| Training or analysis scripts, notebooks, result files                    | [Data or ML](#data-or-ml)                         |
| No license file, with an owner team or a deploy to the team's platform   | [Internal](#internal)                             |
| A site generator and mostly Markdown                                     | [Documentation site](#documentation-site)         |
| One or two scripts and no manifest                                       | [Small script](#small-script)                     |

## Library

Description, install, a complete example with its output, options or API, supported runtimes, license.

- Show the import path of each entry point, and name an optional dependency where the reader needs it.
- Document the options in a table with type, default, and effect. Link to generated API docs when they exist.
- Mark a deprecated name with its replacement, or leave it out.

## Command-line tool

Description, a demo or a first command with its output, install for each package manager, usage, options, configuration, license.

- Start the usage section with examples, then give the options table or link to the manual page.
- Say which source wins: flag, environment variable, or file.
- List the exit codes when a script can act on them.

## Application or service

Description, screenshot, quick start, configuration, deploy, upgrade, docs, license.

- Keep "run it" for users apart from "develop it" for contributors.
- List each setting with its default and if it is required.
- Give the upgrade as steps: the backup, then the command. Say if an older version can read the data after it.

## GitHub Action

Description, a complete workflow, inputs, outputs, permissions, license.

- Use `owner/repo@<tag>` with the newest major tag from `git tag`, and set `permissions` in the example.
- Copy each input from `action.yml`: name, required, default, effect. Read the code for the accepted format.
- Give a complete workflow for each mode that has its own permissions or its own result.
- List an environment variable only when the user sets it. Leave out the variables that the runner sets.
- Say what the action changes, replaces, or deletes with the default inputs, and what the reader can lose.

## Monorepo

What the project is, install of the main package, a table of packages, a link to the contributing guide, license.

- Link each published package to its folder. List private workspaces apart from them.
- Keep usage details in the README of each package. A registry shows that README alone, so it needs its own install and example.

## Design system

Description, install, setup of the provider or styles with one component, packages, live docs and design files, browser support, contributing, license.

- Link to the component docs. Do not copy component APIs into the README.

## Plugin or extension

Description with a screenshot, install from the host's store, usage, commands and key bindings, settings, limits, license.

- Give the minimum host version.
- Copy the settings and commands from the manifest.
- Say when the plugin stays off or does nothing.

## Dotfiles

What it sets up and for which system, warning, install, local settings, what to know, update.

- Before the install command, say what happens to a file and to a folder that already exist, and if the installer makes a backup.
- Run its link or copy command in a temporary folder to see both cases. The result can differ.
- Name each change that lowers security.
- Show where to put identity, keys, and settings of one machine.
- Describe what the setup does for the user, not each file.

## Data or ML

Description, results, setup, data, the pipeline commands in order, hardware and time, limits, license, citation when a paper exists.

- Give each result with its metric, its data split, and the command that reproduces it.
- Say where the data and the trained files come from, their license, and if the repository includes them.

## Internal

What it does and who owns it, run it locally, configuration, deploy, operate, links.

- Take the owner from `CODEOWNERS` or the manifest.
- Leave out badges, license, and an invitation to contribute.
- Link to the runbooks. Keep only the one or two facts that can cause damage.

## Documentation site

What the site is with its address, preview it locally, where the pages are, add a page, how it is published.

- Link to the style guide. Name the license of the content when it differs from the code.

## Small script

What it does, requirements, usage with one example, options, exit codes. Keep it on one screen.
