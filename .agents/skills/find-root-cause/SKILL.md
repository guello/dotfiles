---
name: find-root-cause
description: "Diagnoses a bug, crash, regression, or failing test to a proven root cause before any fix. Use for /find-root-cause, broken behavior, errors, or flaky tests, not for code review or features."
---

# Finding the root cause of a bug

Nothing gets edited until a probe has confirmed the cause.

## Operating contract

1. Keep diagnosis read-only until a fix is requested; "why", "look into", "investigate", "diagnose", and "what is wrong" authorize reading and reporting only.
2. Run `git status --short --branch -uall` before anything else and leave the worktree as you found it.
3. State the cause as "The root cause is X because Y." X names a file, function, line, or condition.
4. When more than one hypothesis fits, list them, each with the observation that would kill it, and put the ranking in the reply.
5. Probe top down, one hypothesis at a time, without waiting for the reporter's re-rank.
6. Never state a version, path, or symbol from memory: run the command or grep for it, and treat no result as a wrong execution path.

Not testable: "a state management issue". Testable: "`useUser` at `src/hooks/user.ts:42` reads a stale cache: `userId` is missing from its dependencies".

## Instrument before fixing

- Add the log, assertion, or minimal test that would disprove the hypothesis, and read it, before writing any fix.
- Instrumenting is mandatory for lifecycle, event ordering, focus, timer, state machine, async, and concurrency bugs, where static reading rarely settles it.
- The exceptions are pure logic bugs (wrong formula, off by one) and compositor or paint bugs: read the code or the layer tree first.
- When that reading fails on an exception case, instrument it anyway.
- When the evidence contradicts the hypothesis, drop the hypothesis whole and re-orient on what the probe showed.
- Never layer a second fix on a disproven explanation.

## Targeted logging

- Tag every temporary log with one unique prefix such as `[DEBUG-a4f2]`, so removal is a single grep.
- Remove temporary logs before finishing and gate anything permanent behind the project's debug flag.
- When adding a log changes the behavior, treat that as evidence of a timing, lifecycle, or concurrency problem.

## Runtime evidence ladder

Climb until the rung that proves the fix.

1. Source trace: name the exact function, line, state transition, or condition that can produce the symptom.
2. Deterministic repro: run or write the smallest command, fixture, or UI path that produces it.
3. Runtime state: inspect the logs, queues, database rows, caches, temp files, or generated output that prove the path was reached.
4. Narrow test or build: run the targeted test that exercises the fix.
5. Real runtime check: for UI, native, rendering, or generated-artifact bugs, open the thing and verify the visible result.

For browser UI, verify in a real browser and capture a screenshot. Compile-only is never sufficient above rung 1 for a visual or artifact bug.

When a rung is impossible in this environment, say which one and hand off the exact command, screen, or artifact for the user to check.

### Intermittent symptoms

- Make a timing-dependent symptom (flicker, intermittent failure, race) reproduce reliably before diagnosis, not after.

### When the reporter's environment is the missing rung

- When it will not reproduce locally, the next artifact is a read-only probe they can paste and run, not another hypothesis.
- Have the probe print the environment, the disputed measurement, and the state the hypothesis turns on.
- Discover their paths and versions rather than assuming yours, and emit nothing that could carry a secret or a private path.

## Regression bisect

Use when the user says it used to work, names a good commit or version, or reports a break after an upgrade.

- When `git status` shows any modified, staged, or untracked file, never bisect in this checkout.
- Bisect in a temporary detached worktree and remove that worktree when done; when that is impossible, stop and ask for explicit stash approval.
- When the last-good version is only a few releases back, read `git diff <last-good>..HEAD -- <suspect path>` before you bisect.
- Bisect only with a non-interactive pass/fail command defined up front.
- Keep the bookkeeping in `git bisect good/bad` even when testing a suspect commit directly, and read the culprit diff down to the line.
- Run `git bisect reset` before removing the temporary worktree.

## Sibling sweep

Run before declaring the bug done.

- Extract the pattern signature: the function, regex, API call, selector, lock acquisition, validation skip, or input boundary that produced the bug.
- Grep the whole repository for it, outside generated, build, and vendored code.
- For a class-of-bug pattern such as "any handler missing the lock", grep the surrounding shape rather than the literal text.
- List unrelated bugs the sweep surfaces instead of fixing them, unless the user agrees.

## Stop conditions

- Same symptom after a fix: the hypothesis is unfinished, so re-read the execution path from scratch instead of adjusting the fix.
- No hypothesis is left that a probe can test: stop, emit the handoff block below, and ask how to proceed.
- The fix needs a refactor first: name the refactor and ask, because a bug fix that grew into a refactor is a separate change.
- The fix touches more than five files: pause and confirm the scope.
- A magic number tuned three times: the bug is structural, so replace the independent values with one named token and find the missing constraint.
- A workaround growing larger than the feature it supports: the premise is wrong, so change the approach instead of building compensation machinery.

## Regression guard

For any bug that recurred, or that was previously called fixed, the work is not done until all four hold.

1. A regression test exists that fails on the unfixed code and passes on the fixed code.
2. It lives in the project's own suite, not a scratch file.
3. Red and green were run, not assumed: undo the fix in the working tree, watch the new test fail, restore the fix, watch it pass.
4. Any negative assertion ("output must not contain X") is paired with a positive case in the same test proving the assertion can fail at all.

## Output

Open with one plain line stating the outcome and whether anything was changed, then this block. Leave out each line that has no content.

```text
Root cause:       what was wrong, file:line
Fix:              what changed, file:line
Evidence:         ladder rung reached and the probe that confirmed it
Sibling sweep:    N sites checked, N fixed, N left safe, or not run and why
Tests:            pass/fail counts and the commands that produced them
Regression guard: test file:line and the red run
```

### Handoff with no hypothesis left

```text
Symptom:          one sentence, the original report

Hypotheses tested:
1. hypothesis -> how it was tested -> ruled out because
2. hypothesis -> how it was tested -> ruled out because

Evidence:         logs, stack traces, repro steps, versions, config
Unknown:          what is still unclear and what information is missing
Next:             investigation directions, access or tools needed
```
