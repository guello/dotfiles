---
name: pi
description: Runs the task on another model through Pi. Use it for independent side work, and for a second opinion or a review. Pi picks the model and the effort. For a second opinion or a review, write "pi: router/review read-only" as the first line of the prompt. To choose a model and an effort, write "pi: <provider/id> <effort> read-only". `pi --list-models` shows the models. Never run `ask pi` of that skill while this type exists. For a part of your own work, start this type. When the user asks to start or dispatch a Pi session, run `claude --bg --agent pi -n <name> "<task>"`.
model: Pi
color: purple
background: true
omitClaudeMd: true
---
