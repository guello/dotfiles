# Agentic context budgets

Review thresholds for agent instructions, skills, references, and specs. A stricter repository budget wins.

A file inside the envelope can still be poor. The counts never prove that a rewrite holds.

## How to apply

- Measure with `scripts/count_tokens.py`. It estimates the tokens that Claude Code counts, with a mean error of 5% on 28 instruction files.
- The estimate needs no tokenizer, so each machine gives the same count. For the exact count in Claude Code, run `scripts/loads.py`.
- Scripts, inline `!` script commands, and generated `BEGIN:`/`END:` comment blocks such as `nextjs-agent-rules` are never measured. The script skips them.
- The script infers each file's role from its path and frontmatter. Pass `--role` to override it.
- A file with no role is for people, such as a README, a changelog, or a docs page. No limit applies to it, also in `.agents` or `.claude`.
- Write to the target. The cap is the failure line, never the goal. Run `--strict` after a rewrite: it fails above target and is the acceptance gate.

### Judge the counts

- Count the effective startup stack after resolving includes and symlinks, memory index included. Count each physical file once.
- Write markdown unwrapped: one paragraph or list item per physical line. Hard column wrapping is a finding.
- Crossing a cap needs a concrete reason and usually a split, a tighter scope, or a move to a reference.
- Keep hard behavior through each edit. Never optimize only for a smaller count.

## Envelope

Values are estimated tokens unless the row says otherwise.

| Surface                                            | Target | Cap   | Limit  |
| -------------------------------------------------- | ------ | ----- | ------ |
| Global entrypoint (user-level `AGENTS.md`)         | 1700   | 1900  | hard   |
| Always-on rule                                     | 900    | 1500  | hard   |
| Always-on rules per tool (count)                   | 2      | 3     | review |
| Always-on total, memory index included             | 3800   | 5400  | review |
| Standing directives in the always-on stack (count) | 60     | 90    | review |
| Scoped rule                                        | 1900   | 3100  | hard   |
| Reference                                          | 4600   | 9200  | soft   |
| `SKILL.md` body                                    | 3800   | 5000  | hard   |
| Agent, command, or output-style definition         | 900    | 1500  | hard   |
| Claude memory index (`MEMORY.md`)                  | 500    | 800   | hard   |
| Repository root `AGENTS.md`                        | 1900   | 3100  | hard   |
| Nested `AGENTS.md`                                 | 800    | 1500  | hard   |
| Specification phase                                | 9200   | 15000 | soft   |
| Line length (characters)                           | 160    | 220   | hard   |
| Sentences per list item (count)                    | 2      | 3     | hard   |
| List items per section (count)                     | 8      | 12    | hard   |

The line rows are the ones that raise adherence. The token rows keep them honest.

One directive per line is the rule the line rows approximate. No script can count it, so the reviewer checks it by reading.

## Hard, soft, and review limits

- `hard`: the counter fails above the cap, and a write hook can block on it.
- `soft`: the counter reports above the cap and never fails. A split can harm a lookup table or a cohesive specification.
- `review`: no per-file check exists. The reviewer measures it with `--total-cap`, with `--catalog`, or by reading.
- A cap is hard for one of three reasons. The tool drops content above a limit, each session pays for the file, or the fix loses nothing.
- The tool drops content for these rows: `SKILL.md` body, skill description, skill catalog, and `MEMORY.md`. Never soften them.
- Claude Code loads the first 200 lines or 25 KB of `MEMORY.md`. Codex reads 32 KiB of combined `AGENTS.md` files.
- After a compaction, Claude Code keeps only the first 5,000 tokens of a skill. That is the cap of the `SKILL.md` body.

### Why a cap is hard

- A split, a scope, or a rewrap fixes a scoped rule, a definition, or a line rule with no loss, so those caps stay hard.
- The entrypoint cap is hard by policy, not by a tool limit. Its fix can lose an instruction, so a swap follows the rules of the repository.
- A target that a file always breaks gives no signal. Set a target where the next addition needs a decision.

## Skill discovery

- Keep a description between 120 and 200 characters. The cap is 250.
- Keep the enabled catalog under 5000 description characters. The cap is 6500.
- A description states what the skill does and when to use it. Workflow detail belongs in the body.
- Duplicate skill names or triggers need one clear winner.
- Claude Code truncates each listing entry at 1,536 characters and the Agent Skills spec caps `description` at 1,024.
- Claude Code gives the skill list 1% of the context window. Codex gives it 2%, or 8,000 characters for an unknown window.
- Above that budget, the tool shortens or drops the descriptions of the skills that are used least.
- `disable-model-invocation: true` hides a skill from the Claude and Pi catalogs. Codex reads `allow_implicit_invocation: false` in `agents/openai.yaml`.

Catalog size is preselection cost. It matters even when no skill is invoked.

## Specifications and plans

Split a large effort by lifecycle and audience instead of deleting detail:

1. `spec.md`: goals, constraints, acceptance criteria, and non-goals.
2. `plan.md`: architecture, sequence, risks, and verification strategy.
3. `tasks.md`: executable checklist and current status.
4. Subsystem references: contracts, schemas, or research loaded only by the phase that needs them.

Keep one phase under 6000 tokens. At 10000, split it unless it is a cohesive machine-consumed artifact whose integrity a split would harm.

## Compaction survival

- The project-root entrypoint is re-injected in full after compaction.
- Path-scoped rules and nested entrypoints are not re-injected. They reload on the next matching file read.
- Invoked skills are re-attached most recent first, 5,000 tokens per skill under a 25,000-token shared budget. Older skills can drop.
