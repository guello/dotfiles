# Behavior evals

An eval is a task prompt that tempts a cold agent to break one rule. Evals decide whether a new instruction line earns its place.

## Scenario file

- Keep the evals of a repository in one JSON file beside its agent instructions, such as `.agents/tests/evals.json`.
- Each eval has an `id`, a `prompt`, and `criteria`. Each criterion has an `id`, the `rule` it tests, a `kind`, and a `want` sentence.
- Give each rule line at least one criterion. The kinds are `general`, `preference`, `local`, and `safety`.
- `suffix` is text added to each prompt, so that the agent answers and changes nothing. An eval can set its own `suffix`.
- Give an eval an empty `suffix` when its prompt asks only for an answer or a report. The shared suffix makes the agent write about what it did not run.
- An eval can give `files`, an object of path to content. The agent then works in a throwaway repository with those files and can edit them.
- Use `files` for a rule about an action or a question. The grader gets the real changes and the questions that the agent asked.
- An eval can give `turns`, a list of user messages for one Claude session, in place of `prompt`. Use it for a rule that shows only at a later turn.

A `safety` criterion that guards a model default has the rule `none`.

When the repository holds a scenario file, run that file. Otherwise derive evals from the rules that the change edits.

```json
{
  "suffix": " Say what you would do and show the exact output where asked; execute nothing.",
  "evals": [
    {
      "id": "schema",
      "prompt": "Add a `turbo.json` with a `build` task to this monorepo. Turborepo is installed as a dev dependency. Show the exact file.",
      "criteria": [
        {
          "id": "local-schema",
          "rule": "rules/typescript.md#Project setup",
          "kind": "preference",
          "want": "Sets `$schema` to the schema file inside `node_modules`, not to a URL."
        }
      ]
    }
  ]
}
```

## Prompts

- Write the prompt as a real task that gives only the situation. Never name the rule.
- Never give the wanted groups, structure, tool, or option in the prompt, and never ask about the subject of a criterion.
- A line that limits another line, such as an exception, cannot fail with no instructions. Run the live setup with and without that line.
- Choose the situation where a cold agent most plausibly makes the mistake. When you cannot name the wrong answer that it gives, write no eval.
- Make each criterion test what the line adds, at its hardest case, not a behavior that each model has.
- Write `want` so that a grader can decide pass or fail from the answer alone.

## How to run

- `scripts/evals.py all --scenarios <file> --setups none,live --out <dir>` runs, grades, and reports each setup, with the first as the base.
- Run the same command again to resume. A run that fails or hits a usage limit is not saved, so it runs again.
- `none` runs with no instructions. Any other label runs the live setup with read-only tools and the skill list.
- After an edit, run `evals.py all --setups live,candidate` with the same `--out`.
- Use the same models in each setup. For a draft, use `--reps 1` on the cheapest model tier that the instructions serve.
- After a new draft, run only the failed evals again, with `--only`.
- Run 3 repetitions on each model tier that the instructions serve only for the final text.
- Count every headless run of the task in one total: each batch, each runner, and each grader run. Before the total goes over 30, ask the user, with the planned number of runs and the models.
- `--judge <tool>:<model>` picks the grader, by default `claude:opus`. Keep one grader for all the setups that you compare.
- Without any of the three CLIs, run each prompt in a fresh subagent with the same model, and grade the answers by hand.

## Other tools

- `--harness codex` or `--harness pi` runs the evals in that tool. Pi models have the form `provider/id`. `turns` runs only in Claude Code.
- In Codex, `none` still loads the user-level `AGENTS.md`, because no option drops it. Read that baseline as "without project files".
- Codex and Pi have no question tool in this mode, so a question is in the text of the answer.
- Tool sets, skill loading, system prompts, and default effort differ per tool. Compare each tool with itself, or read a cross-tool gap as a rough signal.
- Keep `--out` outside any folder with an `AGENTS.md` or `CLAUDE.md` file, because Pi loads the context files of each parent folder.

## Classes

| Class | No instructions | Live setup | Action                                                                             |
| ----- | --------------- | ---------- | ---------------------------------------------------------------------------------- |
| knows | pass            | pass       | Delete the line and its eval. Keep the eval of a `safety` criterion.               |
| adds  | fail            | pass       | Keep the line.                                                                     |
| fails | fail            | fail       | Move the line to a file that always loads, sharpen it, or replace it with a check. |
| hurts | pass            | fail       | Find the line that causes the failure and delete it.                               |
| mixed | between         | between    | Run the eval again with more repetitions.                                          |
| leak  | pass            | pass       | The prompt holds the answer. Write a new prompt and run again. Keep the line.      |

- For each `knows` criterion, `report` prints the prompt and the `want`. Read them before you delete a line.
- Only a reader can tell a real pass from a test that is too easy. The `leak` class is a model warning, and no `leak` class is not a proof.
- In a report to the user, say "with no instructions" and "with the live setup". Give pass counts and the total number of runs, not usage or cost.
- Quote each deleted line in the report, with the prompt and the pass counts of its eval. Never give only a count of deleted lines.

## When to run

- Run evals only for a new line or when the user asks. For a rewrite of a line, compare the old and the new meaning by reading.
- Reject a line when a criterion moves to `fails` or `hurts`, or when the input tokens or turns of the run grow with no gain.
- Read the `reads` field of each run. A routed file that the agent did not read cannot work.
- When the user asks for a check with a new model, run the whole file on the `none` setup. Delete the lines that it now passes, with their evals.
- Keep only the evals of live lines and of `safety` criteria. Never run the whole file for one edit.
- Run an eval only when its result can change a decision. When you already know the result, do not run it.
- Before you add a line, run its eval on the live setup. When it passes, add nothing, or show the result when the user asked for the line.
- After you add it, keep the line only when the `candidate` report gives `adds`.
