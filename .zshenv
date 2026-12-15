export LANG=en_US.UTF-8

# Editor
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
export NODENV_HOOK_PATH=${XDG_CONFIG_HOME:-~/.config}/nodenv/nodenv.d
export NPM_CONFIG_GLOBALCONFIG=${XDG_CONFIG_HOME:-~/.config}/npm/npmrc
export PNPM_HOME=~/.pnpm

# Telemetry
export DO_NOT_TRACK=1
export HOMEBREW_NO_ANALYTICS=1
export CTX7_TELEMETRY_DISABLED=1
export HF_HUB_DISABLE_TELEMETRY=1
export NEXT_TELEMETRY_DISABLED=1
export TURBO_TELEMETRY_DISABLED=1
export VERCEL_TELEMETRY_DISABLED=1
export WRANGLER_SEND_METRICS=false
