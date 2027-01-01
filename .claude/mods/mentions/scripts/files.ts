import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'

const MAX_BUFFER = 256 * 1024 * 1024
const MAX_FOLDERS = 2000
const MAX_FILES = 15
const WEAK_SCORE = 4
const SKIPPED = 'node_modules'

function gitFiles() {
  const argv = [
    '-c',
    'core.fsmonitor=false',
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    ':/',
  ]
  const output = execFileSync('git', argv, {
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  return output.split('\0').filter(Boolean)
}

function walkFiles() {
  const files: string[] = []
  const folders = ['']
  for (const folder of folders) {
    if (folders.length > MAX_FOLDERS) break
    for (const entry of readdirSync(folder || '.', { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === SKIPPED) continue
      if (entry.isDirectory()) folders.push(folder + entry.name + '/')
      else files.push(folder + entry.name)
    }
  }
  return files
}

function projectPaths() {
  let files: string[]
  try {
    files = gitFiles()
  } catch {
    files = walkFiles()
  }
  const paths = new Set(files)
  for (const file of files) {
    let end = file.lastIndexOf('/')
    while (end > 0 && !paths.has(file.slice(0, end + 1))) {
      paths.add(file.slice(0, end + 1))
      end = file.lastIndexOf('/', end - 1)
    }
  }
  return [...paths].filter(path => !/^(\.\.\/)+$/.test(path))
}

function spread(path: string, query: string) {
  let end = -1
  let start = -1
  for (const letter of query) {
    end = path.indexOf(letter, end + 1)
    if (end < 0) return Infinity
    if (start < 0) start = end
  }
  return end - start
}

function score(path: string, query: string) {
  const text = path.toLowerCase()
  const name = text.slice(text.lastIndexOf('/', text.length - 2) + 1)
  if (name.startsWith(query)) return 0
  if (name.includes(query)) return /[a-z0-9]/.test(name[name.indexOf(query) - 1] ?? '') ? 2 : 1
  if (text.includes(query)) return 3
  return WEAK_SCORE + spread(text, query)
}

export function findFiles(text: string) {
  const query = text.toLowerCase()
  const paths = projectPaths()
  if (!query) {
    const files = paths
      .filter(path => /^[^/]+\/?$/.test(path))
      .sort((a, b) => Number(a.startsWith('.')) - Number(b.startsWith('.')) || a.localeCompare(b))
      .slice(0, MAX_FILES)
    return { strong: files, weak: [] }
  }
  const rows = paths
    .map(path => ({ path, score: score(path, query) }))
    .filter(row => row.score < Infinity)
    .sort(
      (a, b) => a.score - b.score || a.path.length - b.path.length || a.path.localeCompare(b.path)
    )
    .filter((row, index) => index < MAX_FILES * 4 && existsSync(row.path))
    .slice(0, MAX_FILES)
  return {
    strong: rows.filter(row => row.score < WEAK_SCORE).map(row => row.path),
    weak: rows.filter(row => row.score >= WEAK_SCORE).map(row => row.path),
  }
}
