import type { EngineInterface } from 'claude-code'

import type { Mentions } from './options.ts'
import type { Described } from './shared.ts'
import { expandPath, homeFolder, MAX_ROWS, pathMention, withoutCode } from './shared.ts'

const REFERENCE = /(?<![^\s("'[])@"?([a-z][\w-]*):(@?[\w-]+(?:[./]@?[\w-]+)*)/gi
const PLAIN_ITEM = /^@?[\w-]+(?:[./]@?[\w-]+)*$/
const SENTENCE_END = /[.,;:!?)\]}'"]+$/
const ARCHIVE = 'archive/'
const SKIPPED = 'node_modules'
const MAX_FOLDERS = 2000

type Item = { path: string; label: string; place: string; isFolder: boolean }

type Search = { isFolder: boolean; foldersLeft: number }

function segmentSource(segment: string) {
  return segment.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*')
}

function patternSource(segments: string[]) {
  return segments
    .map((segment, index) => {
      const isLast = index === segments.length - 1
      if (segment === '**') return isLast ? '/(.+)' : '(?:/(.+))?'
      return segment.includes('*') ? `/(${segmentSource(segment)})` : '/' + segmentSource(segment)
    })
    .join('')
}

async function findPaths(
  $: EngineInterface,
  folder: string,
  segments: string[],
  search: Search
): Promise<string[]> {
  const [segment = '', ...rest] = segments
  const kind = search.isFolder ? 'dir' : 'file'
  if (!segment.includes('*')) {
    const path = folder + '/' + segment
    if (rest.length) return findPaths($, path, rest, search)
    const target = await $.fs.stat(path).catch(() => undefined)
    return target?.kind === kind ? [path] : []
  }

  if (search.foldersLeft-- <= 0) return []
  const isDeep = segment === '**'
  const name = isDeep ? /^/ : new RegExp('^' + segmentSource(segment) + '$')
  const entries = (await $.fs.list(folder).catch(() => [])).filter(
    entry =>
      name.test(entry.name) &&
      entry.name !== SKIPPED &&
      (segment.startsWith('.') || !entry.name.startsWith('.'))
  )
  const folders = entries.filter(entry => entry.kind === 'dir')
  const here = rest.length
    ? isDeep
      ? await findPaths($, folder, rest, search)
      : []
    : entries.filter(entry => entry.kind === kind).map(entry => folder + '/' + entry.name)
  if (!rest.length && !isDeep) return here
  const below = await Promise.all(
    folders.map(entry => findPaths($, folder + '/' + entry.name, isDeep ? segments : rest, search))
  )
  return [...here, ...below.flat()]
}

async function findItems($: EngineInterface, name: string, mentions: Mentions) {
  const home = await homeFolder($)
  const groups = await Promise.all(
    (mentions.patterns.get(name) ?? []).map(async pattern => {
      const isFolder = pattern.endsWith('/')
      const segments = expandPath(pattern, home).split('/').slice(1)
      const source = new RegExp('^' + patternSource(segments) + '$')
      const paths = await findPaths($, '', segments, { isFolder, foldersLeft: MAX_FOLDERS })
      return paths.map((path): Item => {
        const parts = (source.exec(path) ?? []).slice(1).filter(Boolean)
        const label = parts.pop() ?? path.slice(path.lastIndexOf('/') + 1)
        return { path, label, place: parts.join('/'), isFolder }
      })
    })
  )
  return groups.flat()
}

function searchable(text: string) {
  return text.toLowerCase().replaceAll('@', '')
}

function fullName({ label, place }: Item) {
  return searchable(place ? place + '/' + label : label)
}

function rank(item: Item, query: string) {
  const name = searchable(item.label)
  if (name.slice(name.lastIndexOf('/') + 1).startsWith(query)) return 0
  return fullName(item).startsWith(query) ? 1 : 2
}

async function changedLastFirst($: EngineInterface, items: Item[]) {
  const dated = await Promise.all(
    items.map(async item => {
      const file = item.isFolder ? undefined : await $.fs.stat(item.path).catch(() => undefined)
      return { item, changedAt: file?.mtimeMs ?? 0 }
    })
  )
  return dated.sort((a, b) => b.changedAt - a.changedAt).map(({ item }) => item)
}

function findNamed(items: Item[], text: string) {
  const query = searchable(text)
  const exact = items.filter(item => fullName(item) === query)
  return exact.length ? exact : items.filter(item => searchable(item.label) === query)
}

function itemText(item: Item, name: string, items: Item[], home: string) {
  const short = [item.label, fullName(item)].find(
    text => PLAIN_ITEM.test(text) && findNamed(items, text).every(found => found === item)
  )
  return short ? `@${name}:${short} ` : pathMention(item.path, home, item.isFolder)
}

async function pickItems($: EngineInterface, items: Item[], text: string) {
  const query = searchable(text)
  const found = items
    .filter(item => fullName(item).includes(query))
    .sort(
      (a, b) =>
        rank(a, query) - rank(b, query) ||
        a.label.localeCompare(b.label) ||
        a.place.localeCompare(b.place)
    )
  const current = found.filter(item => !fullName(item).startsWith(ARCHIVE))
  const shown = query.startsWith(ARCHIVE) || !current.length ? found : current
  return (query ? shown : await changedLastFirst($, shown)).slice(0, MAX_ROWS)
}

export async function searchItems(
  $: EngineInterface,
  name: string,
  text: string,
  mentions: Mentions
) {
  return pickItems($, await findItems($, name, mentions), text)
}

export async function suggestFolderItems(
  $: EngineInterface,
  name: string,
  text: string,
  mentions: Mentions
) {
  const home = await homeFolder($)
  const items = await findItems($, name, mentions)
  return (await pickItems($, items, text)).map(item => ({
    text: itemText(item, name, items, home),
    label: item.label,
    description: item.place || undefined,
  }))
}

export async function listItemNames(
  $: EngineInterface,
  name: string,
  text: string,
  mentions: Mentions
) {
  const rows = await suggestFolderItems($, name, text, mentions)
  return rows.map(row => row.text.replace(/^@"?|"? ?$/g, ''))
}

export async function locateFile($: EngineInterface, mention: string, mentions: Mentions) {
  const [, name = '', text = ''] = /^([^:]*):([^#]*)/.exec(mention) ?? []
  const items = await findItems($, name.toLowerCase(), mentions)
  const [item, other] = findNamed(items, text.replace(SENTENCE_END, ''))
  return item && !item.isFolder && !other ? item.path : undefined
}

export async function describeItems($: EngineInterface, text: string, mentions: Mentions) {
  const references = new Map(
    [...withoutCode(text).matchAll(REFERENCE)].map(match => [match[0], match])
  )
  const described: Described = { lines: [], missing: [] }
  for (const [mention, [, name = '', target = '']] of references) {
    const type = name.toLowerCase()
    if (!mentions.patterns.has(type)) continue
    const found = findNamed(await findItems($, type, mentions), target)
    if (!found.length) described.missing.push(`@${type}:${target}`)
    for (const { path, isFolder } of found) {
      if (!isFolder && found.length === 1) continue
      const kind = isFolder ? 'folder' : 'file'
      described.lines.push(
        `With ${mention} the user refers to the ${kind} ${JSON.stringify(path)}.`
      )
    }
  }
  return described
}
