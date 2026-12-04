// Git commands and the parsing of their output. Nothing here touches `$`, so tests call it
// directly; `register.ts` runs the commands.

import type { Repo, Snapshot } from './render'

/** The repository root of the working directory. Run once per directory. */
export const TOPLEVEL = ['git', 'rev-parse', '--show-toplevel']

/** The remote URL the repo segment and the links are drawn from. Run once per root. */
export const REMOTE = ['git', 'config', '--get', 'remote.origin.url']

/** The branch the compare link is against, as `origin/<name>`. Run once per root. */
export const DEFAULT_BRANCH = [
  'git',
  'rev-parse',
  '--quiet',
  '--verify',
  '--abbrev-ref',
  'origin/HEAD',
]

/**
 * The branch and the changed tracked files, in one process. Untracked files are not counted,
 * so Git does not walk the working tree, and no optional lock is taken on the index.
 */
export const STATUS = [
  'git',
  '--no-optional-locks',
  'status',
  '--porcelain=v2',
  '--branch',
  '--untracked-files=no',
]

/** Splits a remote URL (https, ssh or scp-like) into host, owner and name. */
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

/** `origin/main` reads `main`; empty output reads undefined. */
export function parseDefaultBranch(output: string) {
  return output.trim().replace(/^origin\//, '') || undefined
}

/**
 * Reads `git status --porcelain=v2 --branch`. The counts match the files of
 * `git diff --cached` (added), `git diff` (modified) and `git diff --diff-filter=D` (deleted).
 */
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
