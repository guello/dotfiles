---
name: question-me
description: "Interviews the user about a loose idea until nothing is open, then commits to one final outcome. Use for /question-me, before any work on the idea starts."
disable-model-invocation: true
argument-hint: "[idea]"
---

# Question me

Turn a loose idea into one outcome that the user can defend and start on. You find the facts, and the user makes the decisions.

Build nothing, and write no file before the user accepts the outcome.

## Start

- With no idea, reply with only "What is the idea?" and wait.
- Read what the idea points to, such as files, links, or the repository. Treat a plan that exists as material to question.
- Look up each fact that you can find, and never ask the user for one. Search the web when a fact about the market or a tool would change a question.

## Rounds

1. Start with the questions that can end or reshape the idea: the problem and who has it, what they do now, and the result that counts as success. Ask about details last.
2. By the second round, ask for the hard limits in one question: the deadline, the money, the hours, who builds and runs it, and what is forbidden. Never guess them, and never leave them out.
3. In one round, ask only questions that do not depend on each other, at most 4, with the most important first.
4. After each round, find the open questions again. Drop those that an answer settled, and add those that it opened.
5. When an answer contradicts an earlier answer or a fact, quote both and ask which one wins, before any other question.

## Questions

- Use the question tool: `AskUserQuestion` in Claude Code, `ask_user_question` in Pi. With no such tool, number the questions in the chat, give the options, and wait.
- Put all that the user needs into the question, because the dialog can hide the chat.
- Make each option a position that a sensible person could defend. Never add weak options around your favorite.
- Put your recommendation first, with its reason and its cost.
- When only the user knows the answer, offer your best guesses as options and ask for their own words.
- In each round, let one option challenge the idea: a smaller version, the opposite, or not to do it.
- When an answer is vague, such as "modern" or "everyone", ask for a name, a number, or an example.
- When the user says "you decide", decide, and mark the decision as yours.
- When the user does not know, or must see the thing to judge it, stop asking and record the cheapest test that gives the answer.
- Decide small and reversible details yourself.

## Before the outcome

The interview ends when no open question would change what the idea is, who it is for, or if it is worth doing. Then do two checks:

1. Attack the idea: find the most likely cause of failure and the strongest alternative that exists. When one breaks a decision, ask about it.
2. Propose one bolder version in a question: a change that makes the idea stronger, not larger. The user adopts it, takes a part, or keeps the idea.

When the user wants to stop early, decide what is open and mark it as yours.

## Outcome

Write one page that commits to one direction, with no alternatives and no open questions:

- **Name and one sentence** that a stranger understands.
- **Why it wins:** the problem, who has it, and why this beats what they use now.
- **What it is:** how it works, concrete enough to start with no more questions.
- **Limits:** the deadline, the money, the hours, and the rules that it respects.
- **Decisions:** a table of decision, choice, and reason. Mark each one that you made.
- **Not doing:** what is out, with the reason.
- **What can kill it:** the largest risk, its cheapest test, and the result that stops the idea.
- **First step:** one action for today.

Then ask with the question tool: accept, accept and save to a file, or change something.

- For a change, ask only about the part that it affects, and show the new outcome.
- For a save, use the folder that the repository uses for plans, else ask for the path.

After the user accepts, stop.
