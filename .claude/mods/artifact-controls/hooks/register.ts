import type { EngineInterface, Register } from 'claude-code'

const GUIDE = 'mcp__claude-artifacts__guide'
const PUBLISH_FILES = 'mcp__claude-artifacts__publish_files'
const PUBLISH_VERSION = 'mcp__claude-artifacts__publish_version'
const TAG = /<artifact-controls[\s>]/
const WIDGET =
  /<style id="artifact-controls-style">[\s\S]*?<\/style>\s*<script id="artifact-controls-script">[\s\S]*?<\/script>\s*/g

const FAILURE =
  'artifact-controls could not add the control to the page, so nothing was saved. Check that each file exists, that its folder is writable, and that no file with the same name and the ending .artifact-controls.html is beside it.'

const INSTRUCTIONS = `# Artifact controls

When an HTML artifact holds variants, options, or tests to compare, add one draggable control that switches between them, without waiting to be asked:

- Give each variant an \`id\` and a name, such as \`<section id="calm" data-variant="Calm">\`. The control shows one at a time and links to it as \`#calm\`, so never use an id that claude.ai reserves: settings, sidebar, customize, upgrade, downloads, or comment-*. For a variant in its own file, use \`<iframe id="page" title="Page" data-variant="Page" data-src="page.html"></iframe>\`.
- Put \`<artifact-controls></artifact-controls>\` after the variants. Put inputs inside it only when the page needs them, and add \`data-1p-ignore data-lpignore="true"\` to text fields.
- Never write its CSS or JS: saving the page with publish_files or publish_version adds them.
- Keep the left and right ends of the bottom of the page free, about 110px high: the user can move this control and Claude's own button to either side.

Do not add it to a document, a single finished page, a final page to share, or an artifact made from a type.`

function isHtml(path: unknown): path is string {
  return typeof path === 'string' && /\.html?$/i.test(path)
}

async function addWidget($: EngineInterface, html: string) {
  if (!TAG.test(html)) return html
  const widget = await $.fs.read(`${$.plugin.root}/assets/widget.html`)
  const page = html.replace(WIDGET, '')
  const end = page.toLowerCase().lastIndexOf('</body>')
  return end < 0 ? page + widget : page.slice(0, end) + widget + page.slice(end)
}

export const register: Register = on => {
  on('tool.describe', { tool: GUIDE }, async ($, e, next) => {
    const answer = await next(e)
    return { ...answer, description: `${answer.description}\n\n${INSTRUCTIONS}` }
  })

  on('tool.call', { tool: PUBLISH_VERSION }, async ($, e, next) =>
    typeof e.content === 'string' ? next({ ...e, content: await addWidget($, e.content) }) : next(e)
  ).catch(($, e, next) => (next.called ? next(e) : { deny: FAILURE }))

  on('tool.call', { tool: PUBLISH_FILES }, async ($, e, next) => {
    if (!Array.isArray(e.files)) return next(e)
    const copies: string[] = []
    try {
      const files = []
      for (const file of e.files) {
        const path: unknown = file.path
        const html = isHtml(file.as) && isHtml(path) ? await $.fs.read(path) : ''
        const page = await addWidget($, html)
        if (!isHtml(path) || page === html) {
          files.push(file)
          continue
        }
        const copy = path.replace(/(\.html?)$/i, '.artifact-controls$1')
        const { isSet } = await $.fs.write(copy, page, { ifVersion: 0 })
        if (!isSet) throw new Error(`${copy} already exists`)
        copies.push(copy)
        files.push({ ...file, path: copy })
      }
      return await next({ ...e, files })
    } finally {
      for (const copy of copies) await $.fs.remove(copy)
    }
  }).catch(($, e, next) => (next.called ? next(e) : { deny: FAILURE }))
}
