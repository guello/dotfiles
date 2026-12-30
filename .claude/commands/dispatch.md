---
description: Start a separate background session from a brief. The result stays there. Optional model and effort.
argument-hint: "[model] [effort] <task>"
disable-model-invocation: true
---

Start a new, separate background session for this request: $ARGUMENTS

Use Pi when the request names it or a non-Claude model, or when it names no Claude model and the work fits Pi. Then load the `claude-pi` skill, choose the model with it, and follow only steps 3 to 6. In step 4, use `--agent pi` in place of `--model` and `--effort`. Add `--model <provider/id>` and `--effort` only for a fixed Pi model.

1. Find the model and the effort in the request, in any position or form, such as `opus high` or "an agent with opus high". The rest of the request is the task.
   - Models: `haiku`, `sonnet`, `opus`, `fable`. Efforts: `low`, `medium`, `high`, `xhigh`, `max`.
2. When the request gives no model or no effort, pick each missing value yourself: the cheapest model and the lowest effort that can do the task well.
   - Use `haiku` for lookups and mechanical edits, `sonnet` for routine code, research, and reviews, and `opus` for complex design, debugging, or wide changes.
   - Never pick `fable` yourself.
   - Use `low` for mechanical work, `medium` by default, `high` for hard reasoning, and `xhigh` or `max` only for the hardest tasks.
3. Write a self-contained brief: the goal, the facts found in this conversation, the constraints, the files, what is done or ruled out, and what to report. The new session cannot see this conversation.
   - When the request does not name evals or other headless model runs, ask the user before you put them in the brief. Write the agreed maximum number of runs in the brief.
4. From the current folder, run `claude --bg --model <model> --effort <effort> -n <name> "<brief>"`, with a short kebab-case name for the task. Pass the brief through a quoted heredoc, so that quotes in it stay intact.
5. Never use the subagent tool for this request.
6. Report the session name, its id, the model, the effort, and one line on why you picked each value that the request did not give.
