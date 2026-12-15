if (($+commands[gls])); then
  alias ls="gls -Hh --color --group-directories-first -I 'Icon'$'\r' -I .DS_Store -I .localized"
else
  alias ls='/bin/ls -GHhp'
fi

alias ll='ls -la'
alias pn=pnpm
alias te='open -a TextEdit'
