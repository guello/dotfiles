const SCOPES: Record<string, string[]> = {
  agents: ['claude', 'codex', 'pi'],
  brew: ['cask', 'mas'],
  chore: ['git'],
  gui: ['ghostty', 'rex', 'vscode', 'zed'],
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
    'scope-per-type': [2, 'always'],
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
