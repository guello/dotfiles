__mole_docker_bytes() {
  emulate -L zsh
  float bytes=${1%%[a-zA-Z]*}
  case ${1##*[0-9.]} in
    kB) (( bytes *= 1e3 )) ;;
    MB) (( bytes *= 1e6 )) ;;
    GB) (( bytes *= 1e9 )) ;;
    TB) (( bytes *= 1e12 )) ;;
  esac
  printf '%.0f' $bytes
}

__mole_docker_format_bytes() {
  emulate -L zsh
  if (( $1 >= 999950000 )); then
    printf '%.2fGB' $(( $1 / 1e9 ))
  elif (( $1 >= 999500 )); then
    printf '%.1fMB' $(( $1 / 1e6 ))
  elif (( $1 >= 1000 )); then
    printf '%.0fKB' $(( $1 / 1e3 ))
  else
    print -rn -- "${1}B"
  fi
}

__mole_docker_paint_size() {
  emulate -L zsh
  local size=${1/kB/KB}
  case $size in
    *[GT]B) __mole_docker_paint '0;31' $size ;;
    *MB) __mole_docker_paint '0;33' $size ;;
    *KB) __mole_docker_paint '0;32' $size ;;
    *) __mole_docker_paint '0;2' $size ;;
  esac
}

__mole_docker_paint() {
  emulate -L zsh
  if (( _mole_docker_use_color )); then
    print -rn -- $'\e['"$1m$2"$'\e[0m'
  else
    print -rn -- $2
  fi
}

__mole_docker_local_host() {
  emulate -L zsh
  local host
  host=$(command docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null) || return 1
  [[ $host == unix:///* && $host != *$'\n'* ]] && print -r -- $host
}

__mole_docker_cli() {
  emulate -L zsh
  [[ $_mole_docker_host == unix:///* ]] || return 1
  BUILDX_BUILDER=default command docker --host $_mole_docker_host "$@"
}

__mole_docker_used_images() {
  emulate -L zsh
  local out
  out=$(__mole_docker_cli ps -aq) || return 1
  local -a containers=(${(f)out})
  (( ${#containers} == 0 )) || __mole_docker_cli inspect --format '{{.Image}}' "${containers[@]}"
}

__mole_docker_old_images() {
  emulate -L zsh
  zmodload zsh/datetime

  local -a used refs
  local out ref id tagged size
  integer cutoff=$(( EPOCHSECONDS - $1 * 86400 ))

  out=$(__mole_docker_used_images) || return 1
  used=(${(f)out})

  out=$(__mole_docker_cli image ls --format '{{.Repository}}:{{.Tag}} {{.Size}}') || return 1
  refs=(${(f)out})
  for ref in "${refs[@]}"; do
    size=${ref##* }
    ref=${ref% *}
    [[ $ref == *'<none>'* ]] && continue
    out=$(__mole_docker_cli image inspect --format '{{.Id}} {{json .Metadata.LastTagTime}}' $ref) || return 1
    id=${out% *}
    strftime -r -s tagged '"%Y-%m-%dT%H:%M:%S' ${${out#* }%%[.Z+]*} 2>/dev/null || continue
    (( ${used[(Ie)$id]} )) && continue
    [[ $tagged == <1-> ]] && (( tagged < cutoff )) && print -r -- "$ref $size"
  done
  return 0
}

__mole_docker_measure() {
  emulate -L zsh
  local out line
  local -a used fields
  float total=0
  case $1 in
    cache)
      out=$(__mole_docker_cli buildx du --format '{{.Reclaimable}} {{.Size}} {{.LastUsedAt}}') || return 1
      for line in ${(f)out}; do
        [[ $line == 'true '*' '(<7-> days|*(week|month|year)*)' ago' ]] || continue
        fields=(${=line})
        (( total += $(__mole_docker_bytes ${fields[2]%\*}) ))
      done
      ;;
    dangling)
      out=$(__mole_docker_used_images) || return 1
      used=(${(f)out})
      out=$(__mole_docker_cli image ls --no-trunc --filter dangling=true --format '{{.ID}} {{.Size}}') || return 1
      for line in ${(f)out}; do
        (( ${used[(Ie)${line% *}]} )) && continue
        (( total += $(__mole_docker_bytes ${line#* }) ))
      done
      ;;
  esac
  printf '%.0f' $total
}

__mole_docker_prune() {
  emulate -L zsh
  local out before after
  if [[ $1 == dangling ]]; then
    before=$(__mole_docker_images_size) || return 1
    __mole_docker_cli image prune --force &>/dev/null || return 1
    after=$(__mole_docker_images_size) || return 1
    print -rn -- $(( before > after ? before - after : 0 ))
    return 0
  fi
  out=$(__mole_docker_cli builder prune --force --filter until=168h 2>/dev/null) || return 1
  local -a totals=(${(M)${(f)out}:#Total*:*})
  local total=${totals[-1]##*[[:space:]]}
  __mole_docker_bytes ${total:-0B}
}

__mole_docker_status() {
  emulate -L zsh
  (( _mole_docker_use_color )) || return 0
  print -rn -- $'\r\e[2K'
  [[ -z $1 ]] || print -rn -- "  $(__mole_docker_paint '0;2' $1)"
}

__mole_docker_print_row() {
  emulate -L zsh
  local label=$1 count=$3 detail
  detail="${count:+$count item${${count:#1}:+s}, }$(__mole_docker_paint_size $(__mole_docker_format_bytes $2))"
  if (( _mole_docker_dry_run )); then
    print -r -- "  $(__mole_docker_paint '0;33' '○') $label · $detail $(__mole_docker_paint '0;33' dry)"
  else
    print -r -- "  $(__mole_docker_paint '0;32' '✓') $label · $detail"
  fi
}

__mole_docker_print_images() {
  emulate -L zsh
  local ref
  for ref in "$@"; do
    print -r -- "    $(__mole_docker_paint '0;2' "${ref% *} · ${${ref##* }/kB/KB}")"
  done
}

__mole_docker_clean_unused() {
  emulate -L zsh
  local kind=$1 label=$2 message=$3 bytes failure='stopped (owner cleanup failed)'
  REPLY=0
  if (( _mole_docker_dry_run )); then
    failure='skipped (size unknown)'
    bytes=$(__mole_docker_measure $kind 2>/dev/null)
  else
    __mole_docker_status $message
    bytes=$(__mole_docker_prune $kind)
    __mole_docker_status
  fi
  if [[ $bytes != <-> ]]; then
    print -r -- "  $(__mole_docker_paint '0;2' '◎') $label · $failure"
    return 0
  fi
  (( bytes )) || return 1
  REPLY=$bytes
  __mole_docker_print_row $label $bytes
}

__mole_docker_clean_old_images() {
  emulate -L zsh
  local label=$1 ref before after
  shift
  local -a removed refused
  integer bytes=0
  if (( ! _mole_docker_dry_run )); then
    before=$(__mole_docker_images_size)
    __mole_docker_status 'Removing Docker images...'
  fi
  for ref in "$@"; do
    (( _mole_docker_interrupted )) && break
    if (( _mole_docker_dry_run )) || __mole_docker_cli image rm ${ref% *} &>/dev/null; then
      removed+=($ref)
      (( bytes += $(__mole_docker_bytes ${ref##* }) ))
    else
      refused+=($ref)
    fi
  done
  if (( ! _mole_docker_dry_run )); then
    after=$(__mole_docker_images_size)
    __mole_docker_status
    [[ $before == <-> && $after == <-> ]] && (( before >= after )) && (( bytes = before - after ))
  fi
  if (( ${#removed} )); then
    __mole_docker_print_row $label $bytes ${#removed}
    __mole_docker_print_images "${removed[@]}"
  fi
  if (( ${#refused} )); then
    print -r -- "  $(__mole_docker_paint '0;2' '◎') $label · could not remove ${#refused} item${${${#refused}:#1}:+s}"
    __mole_docker_print_images "${refused[@]}"
  fi
  reply=(${#removed} $(( ${#removed} ? bytes : 0 )))
}

__mole_docker_images_size() {
  emulate -L zsh
  setopt local_options pipefail
  local size
  size=$(__mole_docker_cli system df --format '{{.Type}} {{.Size}}' | command sed -n 's/^Images //p') || return 1
  [[ -n $size ]] && __mole_docker_bytes $size
}

__mole_docker_free_kb() {
  emulate -L zsh
  command df -Pk /System/Volumes/Data 2>/dev/null | command awk 'NR == 2 { print $4 }'
}

__mole_docker_wait_for_space() {
  emulate -L zsh
  integer target=$1 deadline=$(( SECONDS + 40 )) interrupted=0
  local free
  trap 'interrupted=1' INT
  (( _mole_docker_use_color )) && print
  __mole_docker_status 'Measuring free space...'
  while (( ! interrupted && SECONDS < deadline )); do
    free=$(__mole_docker_free_kb)
    [[ $free == <-> ]] && (( free < target )) || break
    command sleep 1
  done
  __mole_docker_status
  (( _mole_docker_use_color )) && print -rn -- $'\e[1A'
  return 0
}

__mole_docker_free_space_line() {
  emulate -L zsh
  local initial=$1 final=$(__mole_docker_free_kb) delta
  if [[ $final != <-> ]]; then
    print -r -- 'Free space: Unknown'
    return 0
  fi
  if [[ $initial == <-> ]] && (( final != initial )); then
    if (( final > initial )); then
      delta=" (+$(__mole_docker_format_bytes $(( (final - initial) * 1024 ))))"
    else
      delta=" (-$(__mole_docker_format_bytes $(( (initial - final) * 1024 ))))"
    fi
  fi
  print -r -- "Free space: $(__mole_docker_format_bytes $(( final * 1024 )))$delta"
}

__mole_docker_print_summary() {
  emulate -L zsh
  integer width=${COLUMNS:-70}
  (( width < 1 || width > 70 )) && width=70
  local divider=${(l:width::=:)}
  print -r -- $'\n\n'$divider
  print -r -- "$(__mole_docker_paint '1;34' $1)"
  print -rl -- "${@:2}"
  print -r -- $divider$'\n'
}

__mole_docker_clean() {
  emulate -L zsh
  integer _mole_docker_dry_run=${1:-0} docker_only=${2:-0}

  local _mole_docker_use_color=0
  [[ -t 1 && -z ${NO_COLOR-} && ${TERM-} != dumb ]] && _mole_docker_use_color=1

  local out summary REPLY days=${MOLE_DOCKER_IMAGE_AGE_DAYS:-30}
  local -a reply
  if [[ $days != <1-> ]]; then
    print -ru2 -- "mole: invalid MOLE_DOCKER_IMAGE_AGE_DAYS: $days (expected a number of days, 1 or more)"
    return 1
  fi
  if ! out=$(__mole_docker_old_images $days); then
    print -ru2 -- 'mole: failed to list the Docker images'
    return 1
  fi
  local -a images=(${(f)out})
  local free=$(__mole_docker_free_kb)
  integer items=0 bytes=0 rows=0

  print -r -- $'\n'"$(__mole_docker_paint '1;35' 'Clean Docker')"
  if (( _mole_docker_dry_run )); then
    print -r -- $'\n'"$(__mole_docker_paint '0;33' 'Dry Run Mode'), Preview only, no deletions"
  elif [[ -t 0 ]]; then
    local hint='◎ Use --dry-run to preview'
    [[ -z ${MOLE_DOCKER_IMAGE_AGE_DAYS-} ]] && hint+=', MOLE_DOCKER_IMAGE_AGE_DAYS to change the age limit'
    print -r -- $'\n'"$(__mole_docker_paint '0;2' $hint)"
  fi

  print -r -- $'\n'"$(__mole_docker_paint '1;35' '➤ Docker')"
  if (( docker_only )); then
    if __mole_docker_clean_unused cache 'Build cache unused for 7 days' 'Pruning Docker build cache...'; then
      (( ++rows, bytes += REPLY, items += REPLY > 0 ))
    fi
    if (( ! _mole_docker_interrupted )) && __mole_docker_clean_unused dangling 'Dangling images' 'Pruning dangling images...'; then
      (( ++rows, bytes += REPLY, items += REPLY > 0 ))
    fi
  fi
  if (( ${#images} && ! _mole_docker_interrupted )); then
    __mole_docker_clean_old_images "Unused images older than $days day${${days:#1}:+s}" "${images[@]}"
    (( ++rows, items += reply[1], bytes += reply[2] ))
  fi
  (( rows || _mole_docker_interrupted )) || print -r -- "  $(__mole_docker_paint '0;32' '✓') Nothing to clean"

  local heading='Docker cleanup complete'
  (( _mole_docker_dry_run )) && heading='Dry run complete - no changes made'
  local -a details
  if (( _mole_docker_interrupted )); then
    heading='Docker cleanup incomplete'
    (( _mole_docker_dry_run )) && heading='Dry run incomplete'
    details+=("$(__mole_docker_paint '0;2' '◎') Cancelled: a cleanup step was interrupted (exit 130). Remaining cleanup was skipped.")
  fi

  if (( items )); then
    summary="$(__mole_docker_paint_size $(__mole_docker_format_bytes $bytes)) · $items item${${items:#1}:+s}"
    if (( _mole_docker_dry_run )); then
      details+=("Potential space: $summary")
    else
      if (( bytes >= 10000000 && ! _mole_docker_interrupted )) && [[ $free == <-> ]]; then
        __mole_docker_wait_for_space $(( free + bytes / 4096 ))
      fi
      details+=("Removed: $summary" "$(__mole_docker_free_space_line $free)")
    fi
  else
    if (( ! _mole_docker_interrupted )); then
      if (( _mole_docker_dry_run )); then
        summary='No significant reclaimable space detected, Docker already clean.'
        (( rows )) && summary='No additional reclaimable space detected.'
      else
        summary='Docker was already clean; no additional space freed.'
        (( rows )) && summary='No additional space freed.'
      fi
      details+=($summary)
    fi
    details+=("$(__mole_docker_free_space_line)")
  fi
  __mole_docker_print_summary $heading "${details[@]}"
  (( ! _mole_docker_interrupted )) || return 130
}

__mole_run() {
  emulate -L zsh
  local cli=$1
  shift

  local -a args=("${@:#--debug}")
  if [[ $args[1] == uninstall ]]; then
    integer i=${@[(i)uninstall]}
    command $cli "${@[1,i]}" --with-data "${@[i+1,-1]}"
    return
  fi
  local -a options=("${(@)args[2,-1]:#(--dry-run|-n|--docker)}")
  integer docker_only=$(( ${args[(Ie)--docker]} > 0 ))
  if [[ $args[1] != clean ]] || (( ${#options} || ! ( docker_only || ${+commands[docker]} ) )); then
    command $cli "$@"
    return
  fi
  if (( ! ${+commands[docker]} )); then
    print -ru2 -- 'mole: Docker is not installed'
    return 1
  fi

  integer _mole_docker_interrupted=0
  trap '_mole_docker_interrupted=1' INT
  local _mole_docker_host=$(__mole_docker_local_host)
  integer started=0 rc=0 dry_run=0
  [[ ${MOLE_DRY_RUN-} == 1 ]] || (( ${args[(I)(--dry-run|-n)]} )) && dry_run=1
  if [[ $_mole_docker_host == */.orbstack/* ]] && (( ${+commands[orbctl]} )) &&
    [[ $(command orbctl status 2>/dev/null) != Running ]]; then
    [[ -t 1 ]] && print -r -- 'Starting OrbStack...'
    command orbctl start &>/dev/null && started=1
  fi

  if (( ! docker_only && ! _mole_docker_interrupted )); then
    command $cli "$@" || rc=$?
  fi
  if (( rc == 0 && ! _mole_docker_interrupted )); then
    if [[ -z $_mole_docker_host ]]; then
      if (( docker_only )); then
        print -ru2 -- 'mole: the active Docker context is not on this Mac'
        rc=1
      fi
    elif __mole_docker_cli version &>/dev/null; then
      __mole_docker_clean $dry_run $docker_only || rc=$?
    else
      print -ru2 -- 'mole: Docker is not running, its images were skipped'
      rc=$docker_only
    fi
  fi

  (( started )) && command orbctl stop &>/dev/null
  (( rc == 0 && _mole_docker_interrupted )) && rc=130
  return $rc
}

mole() { __mole_run mole "$@" }
mo() { __mole_run mo "$@" }

__mole_uninstall_apps() {
  local -a apps=({/Applications,~/Applications}/{,*/}*.app(N/:t:r)) quoted
  apps=("${(@)apps:#Safari}")
  if [[ -z $compstate[quote] && $PREFIX != *\\* ]]; then
    quoted=("${(@M)apps:#*[^[:alnum:]._-]*}")
    quoted=("${(@)quoted:#*\'*}")
    apps=("${(@)apps:|quoted}")
    compadd "$@" -Q -P "'" -S "' " -d quoted -a quoted
  fi
  compadd "$@" -d apps -a apps
}

__mole_uninstall_completions() {
  _arguments -S \
    '--list[List installed apps]' \
    '--dry-run[Preview app uninstallation without making changes]' \
    '-n[Preview app uninstallation without making changes]' \
    '--permanent[Bypass macOS Trash and delete immediately]' \
    '(--keep-data)--with-data[Start with all personal data selected]' \
    '(--with-data)--keep-data[Start with no personal data selected]' \
    '--debug[Show detailed logs]' \
    '(-h --help)'{-h,--help}'[Show help]' \
    '*:app:__mole_uninstall_apps'
}

_mole_completions() {
  if (( ! ${+_mole_completions_extended} )); then
    autoload +X _mole 2>/dev/null
    [[ ${functions[_mole]} == *'compdef _mole'* ]] && _mole
    functions[_mole]=${functions[_mole]/'case "$words[2]" in'/'shift words; (( CURRENT-- )); case "$words[1]" in (uninstall) __mole_uninstall_completions ;;'}
    functions[_mole]=${functions[_mole]/"(*) _describe 'subcommand' subcommands"/"(*) _message 'no completions'"}
    functions[_mole]=${functions[_mole]/"'--whitelist["/"'--docker[Clean only Docker images and build cache]' '--whitelist["}
    typeset -g _mole_completions_extended=1
    compdef _mole_completions mole mo
  fi
  _mole "$@"
}

if (( $+functions[compdef] && $+functions[_mole] )); then
  compdef _mole_completions mole mo
fi
