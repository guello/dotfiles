typeset -aU fpath
fpath=($HOMEBREW_PREFIX/share/zsh/site-functions $fpath)

ZSH=~/.oh-my-zsh
ZSH_CUSTOM=$XDG_CONFIG_HOME/zsh
ZSH_THEME=squanchy
ZSH_COMPDUMP=${XDG_CACHE_HOME:-~/.cache}/zsh/zcompdump-$ZSH_VERSION
[[ -d ${ZSH_COMPDUMP:h} ]] || mkdir -p ${ZSH_COMPDUMP:h}
ZSH_DISABLE_COMPFIX=true
autoload -Uz $ZSH_CUSTOM/functions/*(N.:t)

HIST_STAMPS=yyyy-mm-dd
zle_highlight+=(paste:none)
zstyle ':bracketed-paste-magic' active-widgets '.self-*'
zstyle ':completion:*' list-dirs-first true
zstyle ':omz:alpha:lib:git' async-prompt false
zstyle ':omz:update' frequency 7
zstyle ':omz:update' mode auto

plugins=(
  colored-man-pages
  colorize
  git-auto-fetch
  gitfast
  themes
  # Custom
  brewfile
  completions
  git-shortcuts
  google
  launchd
  lts
  mole-docker
  npm-global
  plugin
  quarantine
  # From zsh-users
  zsh-autosuggestions
  zsh-syntax-highlighting
)

completions=(
  codex
  docker
  gh
  glab
  mole
  op
  orb
  pnpm
  rex
  tailscale
)

compinit() {
  unfunction compinit
  autoload -Uz compinit
  local dir check=-C
  [[ -e $ZSH_COMPDUMP ]] || check=
  for dir in $fpath; do
    [[ $dir -nt $ZSH_COMPDUMP ]] && check=
  done
  compinit $check "$@"
  [[ -n $check ]] || command touch -c $ZSH_COMPDUMP
}

source $ZSH/oh-my-zsh.sh
