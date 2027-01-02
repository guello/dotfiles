export LANG=en_US.UTF-8
export XDG_CONFIG_HOME=${XDG_CONFIG_HOME:-~/.config}
[[ -S $SSH_AUTH_SOCK ]] || export SSH_AUTH_SOCK=$(launchctl getenv SSH_AUTH_SOCK)

if [[ -n $SSH_CONNECTION ]]; then
  export EDITOR='vim'
else
  export EDITOR='nvim'
fi

# Homebrew
if [[ $CPUTYPE == arm64 ]]; then
  export HOMEBREW_PREFIX=/opt/homebrew
else
  export HOMEBREW_PREFIX=/usr/local
fi
export HOMEBREW_NO_ENV_HINTS=1
export HOMEBREW_NO_UPGRADE_AUTO_UPDATES_CASKS=1

# Node.js
export NODENV_HOOK_PATH=$XDG_CONFIG_HOME/nodenv
export NPM_CONFIG_GLOBALCONFIG=$XDG_CONFIG_HOME/npm/npmrc
export PNPM_HOME=~/.pnpm

# Cache
export NPM_CONFIG_CACHE=${XDG_CACHE_HOME:-~/.cache}/npm
export PYTHONPYCACHEPREFIX=${XDG_CACHE_HOME:-~/.cache}/python
export RUFF_CACHE_DIR=${XDG_CACHE_HOME:-~/.cache}/ruff

# History
export SHELL_SESSIONS_DISABLE=1
export NODE_REPL_HISTORY=${XDG_STATE_HOME:-~/.local/state}/node_repl_history
export SQLITE_HISTORY=${XDG_STATE_HOME:-~/.local/state}/sqlite_history

# Telemetry
export DO_NOT_TRACK=1
export HOMEBREW_NO_ANALYTICS=1
export CTX7_TELEMETRY_DISABLED=1
export NEXT_TELEMETRY_DISABLED=1
export VERCEL_TELEMETRY_DISABLED=1
export WRANGLER_SEND_METRICS=false
