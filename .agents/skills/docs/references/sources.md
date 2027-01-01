# Sources of the formats

Read this file only to change a format or to answer why a format is so. It is not needed to write a doc.

- Convention: a platform needs it, or a published standard states it.
- Common: many projects do it, and no standard needs it.
- Counts are from 113 README files of popular public repositories in 12 project types, read in December 2026.

## README, all types

| Rule                                    | Kind             | Source                                                                                              |
| --------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------- |
| Name and a short description come first | Convention       | Standard Readme, Google, GitHub                                                                     |
| Install comes before usage              | Convention       | Standard Readme. 14 of the 17 README files with both                                                |
| An example with its output              | Common           | Make a README. 53 of 113 have a usage or example section                                            |
| License last                            | Convention       | Standard Readme. 46 of the 53 with a license section put it in the last two                         |
| The contributing guide is a link        | Common           | GitHub shows the file. 61 of 113 have a section                                                     |
| Longer docs are in another place        | Convention       | GitHub, GDS                                                                                         |
| Table of contents                       | Sources disagree | Standard Readme needs it from 100 lines. GitHub generates one. 11 of 113 have it                    |
| Badges                                  | Common           | 67 of 113 have one at the top. No standard needs one                                                |
| Length                                  | Sources disagree | Make a README: too long is better than too short. GitHub and GDS: only what a reader needs to start |
| Section order                           | Sources disagree | Standard Readme fixes titles and order. Make a README calls each section a suggestion               |

- The limits in `scripts/measure.py` are a choice of this skill, on the side of GitHub and GDS.
- In December 2026, the README files of 18 popular GitHub Actions had a median of 1,080 words of prose.
- A line limit failed in a test: the agent packed the prose into long lines and cut examples.

## README, by type

| Type               | Convention                                                                                                     | Common                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Library            | Its registry shows the README: npm, PyPI, crates.io                                                            | Short, about 385 words, with a link to the docs        |
| Command-line tool  | Examples before options: Command Line Interface Guidelines                                                     | Install for each package manager: 10 of 10             |
| Application        | Requirements, how to run it and its tests: GDS template                                                        | Features 8 of 10, contributing 10 of 10                |
| GitHub Action      | Description, inputs, outputs, secrets, environment variables, example: GitHub                                  | Usage 9 of 9, configuration 6 of 9                     |
| Monorepo           | Each published package needs its own README: npm                                                               | Contributing 9 of 10                                   |
| Design system      | None found                                                                                                     | Contributing 9 of 10, license 8 of 10                  |
| Plugin             | The store shows the README or its own file: WordPress.org                                                      | Install 9 of 9                                         |
| Dotfiles           | None found                                                                                                     | Install 9 of 10, license 3 of 10, contributing 0 of 10 |
| Data or ML         | Requirements, training, evaluation, trained models, results: ML Code Completeness. Card metadata: Hugging Face | Citation, 4 of 10                                      |
| Internal           | What it is, contact, status, how to use it: Google                                                             | Not counted: these repositories are private            |
| Documentation site | None found                                                                                                     | Contributing 10 of 10                                  |
| Small script       | None found                                                                                                     | Short, with one usage example                          |

## Other docs

| Doc                   | Convention                                                        | Where sources disagree                                                         |
| --------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Guides and reference  | Four types by reader need: Diataxis                               | Other standards do not need the split                                          |
| Changelog             | Keep a Changelog: six groups, ISO date, newest first              | Common Changelog: four groups, `**Breaking:**` prefix, no `Unreleased` section |
| Release notes         | A summary for users of one version: Good Docs                     | GitHub can generate them from merged pull requests                             |
| Decision record       | Title, status, context, decision, consequences: Nygard            | MADR adds the options and their pros and cons                                  |
| Runbook               | One entry for each alert, with its effect and actions: Google SRE | The SRE Workbook calls the amount of detail contentious                        |
| CONTRIBUTING, SUPPORT | File name and place: GitHub                                       | The content is free                                                            |
| SECURITY              | Supported versions and how to report: GitHub                      | OpenSSF also wants what a reporter can expect, such as a response time         |
| CODE_OF_CONDUCT       | A published text with a contact: Contributor Covenant             | None                                                                           |

The runbook format here uses exact steps. This skill puts `**Breaking:**` from Common Changelog in the groups of Keep a Changelog.

## Links

| Source                            | Address                                                                                                                             |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Standard Readme                   | <https://github.com/RichardLitt/standard-readme/blob/main/spec.md>                                                                  |
| Make a README                     | <https://www.makeareadme.com>                                                                                                       |
| GitHub, README                    | <https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes> |
| GitHub, community files           | <https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions>                                          |
| GitHub, actions                   | <https://docs.github.com/en/actions/how-tos/create-and-publish-actions/manage-custom-actions>                                       |
| Google                            | <https://google.github.io/styleguide/docguide/READMEs.html>                                                                         |
| GDS                               | <https://gds-way.digital.cabinet-office.gov.uk/manuals/readme-guidance.html>                                                        |
| GDS template                      | <https://github.com/alphagov/readme-template>                                                                                       |
| Good Docs                         | <https://gitlab.com/tgdp/templates>                                                                                                 |
| Diataxis                          | <https://diataxis.fr>                                                                                                               |
| Command Line Interface Guidelines | <https://clig.dev>                                                                                                                  |
| Keep a Changelog                  | <https://keepachangelog.com/en/1.1.0/>                                                                                              |
| Common Changelog                  | <https://common-changelog.org>                                                                                                      |
| Nygard                            | <https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions>                                                      |
| MADR                              | <https://adr.github.io/madr/>                                                                                                       |
| Google SRE Workbook               | <https://sre.google/workbook/on-call/>                                                                                              |
| OpenSSF                           | <https://github.com/ossf/oss-vulnerability-guide>                                                                                   |
| Contributor Covenant              | <https://www.contributor-covenant.org/version/3/0/code_of_conduct/>                                                                 |
| ML Code Completeness              | <https://github.com/paperswithcode/releasing-research-code>                                                                         |
| Hugging Face                      | <https://huggingface.co/docs/hub/model-cards>                                                                                       |
| npm                               | <https://docs.npmjs.com/about-package-readme-files>                                                                                 |
| PyPI                              | <https://packaging.python.org/en/latest/guides/making-a-pypi-friendly-readme/>                                                      |
| crates.io                         | <https://doc.rust-lang.org/cargo/reference/manifest.html#the-readme-field>                                                          |
| Docker Hub                        | <https://docs.docker.com/docker-hub/repos/manage/information/>                                                                      |
| WordPress.org                     | <https://developer.wordpress.org/plugins/wordpress-org/how-your-readme-txt-works/>                                                  |
