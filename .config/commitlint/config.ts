import { execFileSync } from 'node:child_process'

const CONFIG_EXCLUDE = ['homebrew', 'zsh']

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).split('\n')

const configScopes = [
  ...new Set(
    [
      ...git('ls-files', '--full-name', ':/.config'),
      ...git('ls-tree', '-r', '--name-only', '--full-tree', 'origin/main', '.config'),
    ]
      .map(path => path.split('/'))
      .filter(parts => parts.length > 2)
      .map(parts => parts[1])
      .filter(name => !CONFIG_EXCLUDE.includes(name))
  ),
]

const scopes: Record<string, string[]> = {
  agents: ['claude', 'codex', 'pi', 'skill'],
  brew: ['cask', 'mas'],
  chore: [],
  ci: [],
  config: configScopes,
  docs: [],
  shell: ['plugin', 'theme'],
}

export default {
  rules: {
    'body-leading-blank': [2, 'always'],
    'body-max-line-length': [2, 'always', 72],
    'header-max-length': [2, 'always', 72],
    'scope-case': [2, 'always', 'lower-case'],
    'scope-per-type': [2, 'always'],
    'subject-case': [2, 'always', 'lower-case'],
    'subject-empty': [2, 'never'],
    'subject-full-stop': [2, 'never', '.'],
    'type-case': [2, 'always', 'lower-case'],
    'type-empty': [2, 'never'],
    'type-enum': [2, 'always', Object.keys(scopes)],
  },
  plugins: [
    {
      rules: {
        'scope-per-type': ({ type, scope }: { type: string; scope?: string }) => {
          const allowed = scopes[type] ?? []
          const valid = scope?.split(/[/\\,]/).every(name => allowed.includes(name)) ?? true
          if (allowed.length === 0) return [valid, `type ${type} does not accept scopes`]
          return [valid, `scope for type ${type} must be one of [${allowed.join(', ')}]`]
        },
      },
    },
  ],
}
