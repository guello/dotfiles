functions[__npm_global_format]="command node ${(q)${0:A:h}}/dump.js"

__npm_global_deps() {
  emulate -L zsh
  [[ -f $NPM_GLOBAL_DIR/package.json ]] || return 0
  command node -p \
    'const d=require(process.argv[1]).dependencies||{};Object.entries(d).map(([k,v])=>`${k}@${v}`).join("\n")' \
    $NPM_GLOBAL_DIR/package.json 2>/dev/null
}

__npm_global_dump() {
  emulate -L zsh
  setopt pipefail
  local json tmp
  json=$(command npm list --global --depth=0 --json 2>/dev/null \
    | __npm_global_format 2>/dev/null) || return 1
  mkdir -p $NPM_GLOBAL_DIR || return 1
  tmp=$(mktemp $NPM_GLOBAL_DIR/package.json.XXXXXX) || return 1
  print -r -- "$json" > $tmp && command mv -f $tmp $NPM_GLOBAL_DIR/package.json && return 0
  rm -f $tmp
  return 1
}

__npm_global_rehash() {
  emulate -L zsh
  (( $+commands[nodenv] )) || return 0
  command nodenv rehash
}

__npm_global_sync() {
  emulate -L zsh
  __npm_global_rehash
  __npm_global_dump || __npm_global_log warn global 'Could not write the manifest'
}

__npm_global_log() {
  emulate -L zsh
  local level=$1 title=$2 line
  local heading=npm
  if [[ -t 2 && -z ${NO_COLOR:-} ]]; then
    local -A colors=(error 31 warn 33)
    heading=$'\e[1mnpm\e[22m'
    level=$'\e['${colors[$level]}m$level$'\e[39m'
    [[ -n $title ]] && title=$'\e[94m'$title$'\e[39m'
  fi
  for line in "${(@f)3}"; do
    print -ru2 -- "$heading $level${title:+ $title}${line:+ $line}"
  done
}

__npm_global_usage() {
  emulate -L zsh
  case $1 in
    dump)
      command cat <<'EOF'
Write the manifest from the installed global packages

Usage:
npm global dump

Run "npm help global" for more info
EOF
      ;;
    update)
      command cat <<'EOF'
Update global packages and write the manifest

Usage:
npm global update [<pkg>...]

Options:
[-i|--interactive]

  -i|--interactive
    Choose the updates with `taze`. Does not accept package names.


aliases: u, up, upgrade, udpate

Run "npm help global" for more info
EOF
      ;;
    *)
      command cat <<'EOF'
Manage global packages

Usage:
npm global <command> [<args>]
npm global dump
npm global update [<pkg>...]

Subcommands:
  dump
    Write the manifest from the installed global packages

  update
    Update global packages and write the manifest

Run "npm global <subcommand> --help" for more info on a subcommand.

Run "npm help global" for more info
EOF
      ;;
  esac
}

__npm_global_reject() {
  emulate -L zsh
  local subcommand=$1
  local -a flags=(${(M)${@:2}:#-*}) positionals=(${${@:2}:#-*})
  if (( ${#flags} )); then
    local flag_label='Unknown cli flag'
    (( ${#flags} > 1 )) && flag_label+=s
    __npm_global_log error code EUNKNOWNCONFIG
    __npm_global_log error '' "$flag_label:"$'\n'"${(F)flags/#/  - }"$'\n''Run `npm help config` for supported options.'
    return 1
  fi
  local message='Unknown positional argument'
  (( ${#positionals} > 1 )) && message+=s
  message+=": ${(j:, :)positionals}"$'\n\n'
  __npm_global_log error code EUSAGE
  __npm_global_log error '' $'\n'"$message$(__npm_global_usage $subcommand)"
  return 1
}

npm() {
  emulate -L zsh
  : ${NPM_GLOBAL_DIR:=${XDG_CONFIG_HOME:-~/.config}/npm}

  if [[ $1 == global ]]; then
    shift
    local -i help=$(( ${@[(Ie)-h]} || ${@[(Ie)--help]} ))
    case $1 in
      '')
        __npm_global_log error '' 'global must be called with arguments'
        return 1
        ;;
      -h|--help)
        __npm_global_usage
        return 0
        ;;
      dump)
        if (( help )); then
          __npm_global_usage dump
          return 0
        fi
        if (( $# > 1 )); then
          __npm_global_reject dump "${@:2}"
          return 1
        fi
        if ! __npm_global_dump; then
          __npm_global_log error '' 'Could not write the manifest'
          return 1
        fi
        return 0
        ;;
      update|u|up|upgrade|udpate)
        if (( help )); then
          __npm_global_usage update
          return 0
        fi
        if (( ${@[(Ie)-i]} || ${@[(Ie)--interactive]} )); then
          local -a extra=("${(@)${@:2}:#(-i|--interactive)}")
          if (( ${#extra} )); then
            __npm_global_reject update "${extra[@]}"
            return 1
          fi
          command npx --yes --loglevel=warn taze major -g -I -i || return $?
          __npm_global_sync
          return 0
        fi
        ;;
    esac
    set -- --global "$@"
  fi

  local -a install_commands=(
    install add i in ins inst insta instal isnt isnta isntal isntall
  )
  local -a dump_commands=(
    $install_commands
    uninstall unlink remove rm r un
    update u up upgrade udpate
  )
  local -a value_flags=(
    --prefix --registry --userconfig --globalconfig --cache --tag
    --omit --include --workspace -w --save-prefix --before --node-options --location
  )
  local -a args=("$@")

  local tok cmd=''
  local -i global=0 skip_next=0 npkgs=0 cmd_index=0 i
  for (( i = 1; i <= ${#args}; i++ )); do
    tok=$args[$i]
    if (( skip_next )); then
      skip_next=0
      continue
    fi
    case $tok in
      --global|--global=true) global=1 ;;
      --location=global) global=1 ;;
      --location) [[ $args[$(( i + 1 ))] == global ]] && global=1 ;;
      -*) [[ $tok != --* && $tok == *g* ]] && global=1 ;;
    esac
    if [[ $tok != *=* ]] && (( ${value_flags[(Ie)$tok]} )); then
      skip_next=1
      continue
    fi
    if [[ -z $cmd ]] && (( ${dump_commands[(Ie)$tok]} )); then
      cmd=$tok
      cmd_index=$i
    fi
  done

  skip_next=0
  for (( i = cmd_index + 1; cmd_index && i <= ${#args}; i++ )); do
    tok=$args[$i]
    if (( skip_next )); then
      skip_next=0
      continue
    fi
    if [[ $tok == -- ]]; then
      (( npkgs += ${#args} - i ))
      break
    fi
    if [[ $tok == -* ]]; then
      if [[ $tok != *=* ]] && (( ${value_flags[(Ie)$tok]} )); then
        skip_next=1
      fi
      continue
    fi
    (( npkgs++ ))
  done

  if (( ! global )) || (( ${@[(Ie)-h]} || ${@[(Ie)--help]} )); then
    command npm "$@"
    return $?
  fi

  if (( npkgs == 0 )) && (( ${install_commands[(Ie)$cmd]} )); then
    local -a deps
    deps=(${(f)"$(__npm_global_deps)"})
    if (( ! ${#deps} )); then
      __npm_global_log error '' "No dependencies saved in $NPM_GLOBAL_DIR/package.json"
      return 1
    fi
    command npm install --global "${deps[@]}" || return $?
    __npm_global_rehash
    return 0
  fi

  command npm "$@"
  local exit=$?

  if (( exit == 0 )) && (( ${dump_commands[(Ie)$cmd]} )); then
    __npm_global_sync
  fi

  return $exit
}

_npm_completions() {
  local -a args=("${(@)words[2,CURRENT]}") line
  local -i global=0

  if (( CURRENT == 2 )); then
    compadd -Q -- global
  elif [[ $words[2] == global ]]; then
    global=1
    shift args
    if (( CURRENT == 3 )); then
      compadd -Q -- dump
    else
      case $args[1] in
        dump) return 0 ;;
        update|u|up|upgrade|udpate) compadd -Q -- -i --interactive ;;
      esac
    fi
  elif (( ${args[(Ie)-g]} || ${args[(Ie)--global]} )); then
    global=1
    args=("${(@)args:#(-g|--global)}")
  fi

  if (( global && ${#args} > 1 )); then
    case $args[1] in
      uninstall|unlink|remove|rm|r|un|update|u|up|upgrade|udpate)
        args=(uninstall "$args[-1]")
        ;;
    esac
    line=(npm --global "${args[@]}")
  else
    line=(npm "${args[@]}")
  fi

  local buffer="${line[*]}"
  local -a native_commands
  native_commands=(${(f)"$(COMP_CWORD=$(( ${#line} - 1 )) \
    COMP_LINE=$buffer \
    COMP_POINT=${#buffer} \
    command npm completion -- "${line[@]}" 2>/dev/null)"})
  compadd -Q -- ${native_commands:#*.DS_Store*}
}

if (( $+functions[compdef] )); then
  compdef _npm_completions npm
fi
