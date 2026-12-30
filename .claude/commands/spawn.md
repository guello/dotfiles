---
description: Start a subagent from a brief. The result returns here. Optional model and effort.
argument-hint: "[model] [effort] <task>"
disable-model-invocation: true
---

Start a subagent in this session for this request: $ARGUMENTS

Use Pi when the request names it or a non-Claude model, or when it names no Claude model and the work fits Pi. Then load the `claude-pi` skill, choose the model with it, start the subagent `pi`, and skip the steps below. When that type is not available, use `ask pi` of the skill.

1. Find the model and the effort in the request, in any position or form, such as `opus high` or "a subagent with opus high". The rest of the request is the task.
   - Models: `haiku`, `sonnet`, `opus`, `fable`. Efforts: `low`, `medium`, `high`, `xhigh`, `max`.
2. When the request gives no model or no effort, pick each missing value yourself: the cheapest model and the lowest effort that can do the task well.
   - Use `haiku` for lookups and mechanical edits, `sonnet` for routine code, research, and reviews, and `opus` for complex design, debugging, or wide changes.
   - Never pick `fable` yourself.
   - Use `low` for mechanical work, `medium` by default, `high` for hard reasoning, and `xhigh` or `max` only for the hardest tasks.
3. Write a self-contained brief: the goal, the facts found in this conversation, the constraints, the files, what is done or ruled out, and what to report.
4. Call the subagent tool with that brief, and set its `model` and `effort` to the values from step 1 or 2.
5. Never start a background session with `claude --bg` for this request.
6. Say which model and effort the subagent runs on, and one line on why you picked each value that the request did not give. When the subagent reports, give its result.
