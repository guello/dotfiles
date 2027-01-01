import type { EngineInterface } from 'claude-code'

import type { Described } from './shared.ts'
import { configFolder, elapsed, MAX_ROWS, withoutCode } from './shared.ts'

const MARK = '@artifact:'
const REFERENCE = /(?<![^\s("'[])@"?artifact:([\p{L}\p{N}][\p{L}\p{N}_-]*)/giu
const SERVER = 'claude-artifacts'
const LIMIT = 200
const STALE_MS = 60_000

type Artifact = { title: string; url: string; updatedAt: number; type?: string }

type ArtifactRecord = {
  title?: string
  url?: string
  rel?: string
  updated_at?: string
  type_title?: string
  soft_deleted?: boolean
}

let artifacts: Artifact[] = []
let requestedAt = 0

function parseArtifacts(text: string) {
  const { artifacts: records = [] } = JSON.parse(text) as { artifacts?: ArtifactRecord[] }
  return records.flatMap(({ title, url, rel, updated_at, type_title, soft_deleted }): Artifact[] =>
    title && url && rel === 'mine' && !soft_deleted
      ? [{ title, url, updatedAt: Date.parse(updated_at ?? '') || 0, type: type_title }]
      : []
  )
}

async function savedFile($: EngineInterface) {
  return (await configFolder($)) + '/state/mentions-artifacts.json'
}

async function knownArtifacts($: EngineInterface) {
  if (artifacts.length) return artifacts
  const text = await $.fs.read(await savedFile($)).catch(() => '[]')
  return JSON.parse(text) as Artifact[]
}

async function loadArtifacts($: EngineInterface) {
  const connection = await $.mcp.connect(SERVER)
  if (!connection.isConnected) return
  const result = await $.mcp.call(connection.server, 'list_artifacts', { limit: LIMIT })
  const text = result.content.find(block => block.text?.startsWith('{'))?.text
  if (result.isError || !text) return
  artifacts = parseArtifacts(text).sort((a, b) => b.updatedAt - a.updatedAt)
  await $.fs.write(await savedFile($), JSON.stringify(artifacts))
}

export async function refreshArtifacts($: EngineInterface) {
  const now = await $.clock.now()
  if (now - requestedAt < STALE_MS) return
  requestedAt = now
  $.clock.after(0, () => void loadArtifacts($).catch(() => undefined))
}

function searchable(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

function slug(title: string) {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
}

function markdownLink({ title, url }: Artifact) {
  return `[${title.replace(/[\\[\]]/g, '\\$&')}](${url})`
}

function named(artifacts: Artifact[], name: string) {
  const target = searchable(name)
  return artifacts.filter(({ title }) => target && searchable(title) === target)
}

function mentionOrLink(artifact: Artifact, artifacts: Artifact[]) {
  const isUnique = named(artifacts, artifact.title).length === 1
  return isUnique ? MARK + slug(artifact.title) : markdownLink(artifact)
}

async function searchArtifacts($: EngineInterface, text: string) {
  const query = searchable(text)
  const isPrefixed = ({ title }: Artifact) => searchable(title).startsWith(query)
  return (await knownArtifacts($))
    .filter(({ title }) => searchable(title).includes(query))
    .sort((a, b) => Number(isPrefixed(b)) - Number(isPrefixed(a)))
    .slice(0, MAX_ROWS)
}

export async function listArtifactNames($: EngineInterface, text: string) {
  return (await searchArtifacts($, text)).map(({ title }) => 'artifact:' + slug(title))
}

export async function suggestArtifacts($: EngineInterface, token: string) {
  await refreshArtifacts($)
  const now = await $.clock.now()
  const known = await knownArtifacts($)
  return (await searchArtifacts($, token.slice(MARK.length))).map(artifact => ({
    text: mentionOrLink(artifact, known) + ' ',
    label: artifact.title,
    description: [artifact.type, elapsed(now - artifact.updatedAt)].filter(Boolean).join(' · '),
  }))
}

export async function describeArtifacts($: EngineInterface, text: string) {
  const mentions = new Map(
    [...withoutCode(text).matchAll(REFERENCE)].map(([mention, target = '']) => [mention, target])
  )
  const described: Described = { lines: [], missing: [] }
  if (!mentions.size) return described
  const known = await knownArtifacts($)
  for (const [mention, target] of mentions) {
    const found = named(known, target)
    if (!found.length) described.missing.push(MARK + target)
    for (const { title, url } of found) {
      described.lines.push(
        `With ${mention} the user refers to the artifact ${JSON.stringify(title)}: ${url}`
      )
    }
  }
  return described
}
