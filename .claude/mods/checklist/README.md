# Checklist

Claude Code mod that publishes checklists of manual steps on [claude.ai](https://claude.ai) and keeps them in sync.

You and Claude change the same list: you on the page, Claude from the session.

## Usage

Ask Claude for a checklist, such as `Make a checklist of the release steps`. Claude publishes the page and returns its link.

`/checklist` lists the open items of all your checklists.

On the page:

- Click a description to edit it. Drag an item to move it.
- Right-click an item to see its actions and their shortcuts.
- **Send to Claude** sends the item to the session of the checklist. When no session can take it, the action copies the text instead.
- **Copy reference** copies a link to the item, which you can paste in a prompt.
- The `⋯` button next to the title changes the theme and the color mode.

## Limitations

- The session must have the `claude-artifacts` MCP server.
- A new checklist is private. Claude can edit each checklist that you name, also a shared one, and does not ask for permission.
