# Checklist

Claude Code mod that publishes checklist pages of manual steps on [claude.ai](https://claude.ai) and keeps them in sync.

The person ticks, adds, edits, drags, and deletes items on the page. Claude reads and changes the same list.

## Usage

- The `checklist` tool, which Claude loads through tool search:
  - `create`: publishes a new checklist page and returns its link and the id of each section and item.
  - `read`: returns one checklist with its ids, or the open items of every checklist made with the tool.
  - `edit`: adds, edits, checks, moves, and removes items and sections.
- `/checklist`: lists the open items of every checklist made with the tool.

## Design

- `assets/index.html` is the same page for every checklist. It reads all content from the artifact database:

  | Document      | Fields                                                                                                |
  | ------------- | ----------------------------------------------------------------------------------------------------- |
  | `meta/page`   | `slug`, `subtitle`                                                                                    |
  | `groups/<id>` | `name`, `order`, `deleted`                                                                            |
  | `items/<id>`  | `group`, `order`, `title`, `description`, `flag`, `done`, `working`, `workingAt`, `thread`, `deleted` |

- Deletes are soft (`deleted: true`), so the page can undo them.
- The `start` op marks an item as in progress. The page then shows the Claude logo next to the title, with the soft fade of the claude.ai loading placeholders. Its tooltip, a copy of the claude.ai tooltip, says that Claude is working on the item.
  - `stop` and `check` clear the mark. The page also hides a mark that is older than 2 hours, so a session that ends early leaves no stale mark.
- The heading is the artifact title. The page reads it with `metadata()` of the `artifact` capability, on load, every 30 seconds, and when the tab gets focus. A rename on claude.ai shows without a reload.
- The description below the title and the description of each item are edited in place. A click opens the text at the pointer. A click outside, Escape, or ⌘Enter saves it.
  - Enter adds a line in an item description and saves the page description.
  - The `⋯` menu of an item without a description has Add description.
- The `⋯` menu of a section has Add item, which opens the form at the end of the section.
- A right click on an item opens its actions. The shortcuts in this menu also work on the item that has the focus.
  - New section moves the items below into a new section after the current one. Nothing is saved before the name is saved.
  - Send to Claude posts a comment on the item and sends it to the Claude session of the artifact. The next send replies in the same thread, saved in `thread`. When no session can take it, the item is Copy for Claude, which copies the same text.
  - Copy reference copies the checklist link, `#`, and the item id. The link opens the page at the item, and the tool accepts it as `checklist` and as `item`.
- The progress bar turns to the success green of the theme when all items are done.
- The `⋯` button next to the title opens the options menu, a copy of the claude.ai artifact options menu. It has two submenus:
  - Theme: Claude, the default, uses the colors and fonts of claude.ai. Its primary buttons use the Claude brand color. GitHub uses the Primer colors.
  - Color mode: Auto follows the system and claude.ai. Light and Dark override them.
  - The page saves the choices of each viewer in their browser.
- The tool calls the `claude-artifacts` MCP server with the session's sign-in. It publishes the page, declares the `db` and `comments` capabilities and `artifact` with `publish: false`, and writes the content in batches of 50 operations.
- Each `edit` reads the documents first and writes with their versions. A write that conflicts with a change on the page is retried once.
- The mod keeps the checklists it made in its store, for `read` without a checklist and for `/checklist`.

## Limitations

- The session must have the `claude-artifacts` MCP server.
- Calls from the mod skip the permission prompt. The tool writes only to private artifacts that it made or that Claude names.
- Checklists that the old `checklist` skill made use another page and data format. The tool does not read them.
