import type { Snapshot } from '../../hooks/render'

/** A session in a GitHub repo, 13h56m into the weekly window. NOW is its clock. */
export const snapshot: Snapshot = {
  cwd: '/work/glore',
  home: '/work',
  repo: { host: 'github.com', owner: 'acme', name: 'glore' },
  branch: 'fix/editor',
  defaultBranch: 'main',
  changes: { added: 0, modified: 4, deleted: 0 },
  model: 'Opus 5.5 (1M context)',
  effort: 'high',
  context: { tokens: 341_600, window: 1_000_000, percent: 34 },
  fiveHour: { pct: 21, resetsAt: 1_000_000 + 34 * 60 },
  sevenDay: { pct: 7, resetsAt: 1_000_000 + 604_800 - (13 * 3600 + 56 * 60) },
}
