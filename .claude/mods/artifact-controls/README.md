# Claude Code Artifact Controls

Claude Code mod that adds a draggable control to the artifacts that compare variants on [claude.ai](https://claude.ai). The control looks and moves like the button of Claude on the same page.

## Usage

Ask Claude for an artifact with variants, such as `Make three versions of this landing page`. Claude marks each variant, and the mod adds the control when Claude saves the page.

On the page:

- Click the button, or press Alt+comma (`⌥,` on a Mac), to open the card. Press the shortcut again, press Esc, or click outside, to close it.
- Select a number, use the arrow buttons, or press the left and right arrow keys to change the variant. Each variant has its own link, such as `#calm`.
- Drag the button to a corner, or to the left or right edge. With the keyboard, use the arrow keys. The page remembers the position.

## Page format

```html
<section id="calm" data-variant="Calm">…</section>
<iframe id="page" title="Full page" data-variant="Full page" data-src="page.html"></iframe>
<artifact-controls></artifact-controls>
```

- A variant is an element with an `id` and a `data-variant` name. The iframe loads its file when you first show it.
- Inputs inside `<artifact-controls>` show in the card. The page reads their events.
- On a touch screen, the card opens with no keyboard. The keyboard opens when you tap a text field.
- The mod adds [`assets/widget.html`](assets/widget.html) before `</body>`. When the page already has the control, the mod replaces it with the present version.

## Limitations

- The session must have the `claude-artifacts` MCP server.
- The mod changes only pages that Claude saves as a full page or from files. A small edit of a saved page does not add or update the control.
- Artifacts made from a type, such as slides and documents, get no control.
- A page cannot read the position of the button of Claude. Thus the control always keeps the corners free for that button, and the two do not overlap at rest.
- The shortcut works only when the focus is in the page, not in the top bar of claude.ai.
