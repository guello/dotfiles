const SCOPES: Record<string, string[]> = {
  agents: ['claude', 'codex', 'pi'],
  brew: ['cask', 'mas'],
  chore: ['git'],
  gui: ['rex', 'zed'],
  macos: ['launchd'],
  node: ['npm'],
  python: [],
  ruby: [],
  shell: ['ssh'],
  tui: ['lazygit', 'nvim', 'vim'],
  zsh: ['plugin', 'theme'],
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
    'type-enum': [2, 'always', Object.keys(SCOPES)],
  },
  plugins: [
    {
      rules: {
        'scope-per-type': ({ type, scope }: { type: string; scope?: string }) => {
          const allowed = SCOPES[type] ?? []
          const valid = scope?.split(/[/\\,]/).every(name => allowed.includes(name)) ?? true
          if (allowed.length === 0) return [valid, `type ${type} does not accept scopes`]
          return [valid, `scope for type ${type} must be one of [${allowed.join(', ')}]`]
        },
      },
    },
  ],
}
