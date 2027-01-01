# Where the doc is displayed

Check the rules of each place that shows the file.

| Place                         | Rules                                                                                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub                        | Relative links work. The copy in `.github/` wins over the root, and the root wins over `docs/`. Content above 500 KiB is cut.                 |
| npm                           | Shows `README.md` of the package root as GitHub Markdown. It updates only when a version is published.                                        |
| PyPI                          | Shows the `readme` file of `pyproject.toml`. Relative links and images break: use absolute HTTPS URLs. It does not support Sphinx directives. |
| crates.io                     | Shows `readme` of `Cargo.toml`. Set `repository`, or relative links break.                                                                    |
| pkg.go.dev                    | Shows the README and the package comment. Put the API docs in Go comments.                                                                    |
| GitHub Marketplace            | Shows the README of the action repository.                                                                                                    |
| Docker Hub                    | The short description has at most 100 characters. Set the overview by hand or from an automated build.                                        |
| Hugging Face                  | The README is the model or dataset card. It starts with YAML metadata: license, language, tags, datasets, base model.                         |
| WordPress.org                 | Reads `readme.txt` in its own format: a header with `Stable tag`, then fixed sections. Keep it below 10 KB.                                   |
| Helm and Terraform registries | Show the README of the chart or module. Generate the table of values or inputs from the source.                                               |

- When two places show one file, obey the stricter rule.
- Build an absolute link from `git remote -v` and the default branch. Check that the target path exists.
