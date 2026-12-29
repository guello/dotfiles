import type { Repo, Snapshot } from './render'

export const TOPLEVEL = ['git', 'rev-parse', '--show-toplevel']

export const REMOTE = ['git', 'config', '--get', 'remote.origin.url']

export const DEFAULT_BRANCH = [
  'git',
  'rev-parse',
  '--quiet',
  '--verify',
  '--abbrev-ref',
  'origin/HEAD',
]

export const STATUS = [
  'git',
  '--no-optional-locks',
  '-c',
  'core.fsmonitor=false',
  'status',
  '--porcelain=v2',
  '--branch',
  '--untracked-files=no',
]

export function parseRemote(remote: string | null | undefined): Repo | undefined {
  if (!remote) return undefined
  const match = remote
    .trim()
    .match(/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/]+@)?([^/:]+)(?::\d+)?[/:](.+?)(?:\.git)?\/*$/i)
  const [, host, path] = match ?? []
  if (!host || !path) return undefined
  const parts = path.split('/').filter(Boolean)
  const name = parts.pop()
  if (!name || !parts.length) return undefined
  return { host: host.toLowerCase(), owner: parts.join('/'), name }
}

export function parseDefaultBranch(output: string) {
  return output.trim().replace(/^origin\//, '') || undefined
}

export function parseStatus(output: string): Pick<Snapshot, 'branch' | 'changes'> {
  const changes = { added: 0, modified: 0, deleted: 0 }
  let branch: string | undefined
  for (const line of output.split('\n')) {
    if (line.startsWith('# branch.head ')) {
      const head = line.slice('# branch.head '.length)
      branch = head === '(detached)' ? undefined : head
      continue
    }
    const kind = line[0]
    if (kind !== '1' && kind !== '2' && kind !== 'u') continue
    const index = line[2]
    const tree = line[3]
    if (kind === 'u') {
      changes.added++
      changes.modified++
      continue
    }
    if (index !== '.') changes.added++
    if (tree !== '.') changes.modified++
    if (tree === 'D') changes.deleted++
  }
  return { branch, changes }
}
