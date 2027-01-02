# guello/dotfiles

Portable, version-controlled macOS setup.

> [!WARNING]
> This setup is highly opinionated. Fork it, read it, and remove what you do not want or need. Use everything at your own risk.

## Features

- **[Tracked home directory](/.gitignore)**: the root `.gitignore` ignores everything but what is manually allowed.
- **[Homebrew](/.config/homebrew/Brewfile)**: one managed Brewfile for formulae, casks, and App Store apps.
- **[Zsh](/.config/zsh)**: custom Oh My Zsh setup with enhanced plugins, functions, and themes.
- **[Runtimes](/.config/zsh/plugins/lts)**: managed Node.js, Python, and Ruby installations.
- **[npm](/.config/npm/package.json)**: one `package.json` to track and auto-install global packages with each new Node.js version.
- **[Git](/.config/git)**: signed commits, `delta` diffs, checks and guards before each push.
- **[AI agents](/.agents)**: set of instructions, skills, and hooks for Claude Code and Pi.
- **[Launch agents](/.config/launchd)**: useful jobs starting at login or on a schedule.
- **[Editor](/.config/nvim)**: Neovim and [lazygit](/.config/lazygit).
- **[Terminal](/.config/rex)**: Rex with custom key bindings and modes.

## Architecture

```sh
~
├── .agents/
│   ├── hooks/
│   │   ├── check-commit-question  # require the commit skill
│   │   ├── check-context-budgets  # report agent files that are too long
│   │   ├── check-new-test         # verify if a new test is necessary
│   │   ├── check-package-manager  # block wrong package managers
│   │   ├── check-question         # ask with question tools only
│   │   ├── check-subagent-model   # require a model for general subagents
│   │   ├── check-writing          # block text that breaks writing rules
│   │   ├── format-edited-file     # format edited file
│   │   └── name-session           # auto assign a short kebab-case name
│   ├── rules/
│   │   ├── dotfiles/              # this repository
│   │   ├── browser                # browser work and ui
│   │   ├── cloud                  # claude cloud instructions and jobs
│   │   ├── comparisons            # products, libraries, tools
│   │   ├── design                 # interfaces and visual styles
│   │   ├── github                 # issues and pull requests
│   │   ├── motion                 # animations
│   │   ├── sentry                 # sentry
│   │   ├── shell                  # shell scripts and containers
│   │   ├── typescript             # typescript, react, next.js
│   │   └── vercel                 # vercel cli
│   ├── skills/
│   │   ├── agent-config/          # set up and audit agent configuration
│   │   ├── agent-memory/          # clean the memory and sync it
│   │   ├── ask-me/                # question an idea until it is clear
│   │   ├── claude-pi/             # run models through pi
│   │   ├── commit/                # split and commit changes
│   │   ├── docs/                  # write and audit documentation
│   │   ├── find-root-cause/       # prove the cause of a bug before the fix
│   │   ├── notes/                 # save and find notes, prompts, and tasks
│   │   ├── session-history/       # search and read past sessions
│   │   └── social-reader/         # read posts and discussions
│   └── AGENTS.md
├── .claude/
│   ├── agents/
│   │   ├── code-reviewer          # review finished changes
│   │   ├── explorer               # explore code
│   │   └── pi                     # run a task through pi
│   ├── commands/
│   │   ├── deploy-artifact        # publish an artifact to cloudflare
│   │   ├── dispatch               # run a task in a separate session
│   │   └── spawn                  # run a subagent
│   └── mods/
│       ├── artifact-controls/     # switch the variants of an artifact
│       ├── attach/                # move a remote session to the background
│       ├── checklist/             # build checklist artifacts
│       ├── delete/                # delete a session and its data
│       ├── mentions/              # mention sessions, artifacts, folders
│       ├── pi/                    # use pi in background sessions and subagents
│       ├── shell/                 # run a command without context
│       ├── statusline/            # show git, model, context, and limits
│       ├── timestamps/            # show the time of each message
│       ├── typescript-lsp/        # enhanced typescript language server
│       └── web/                   # open the session on claude.ai
├── .config/
│   ├── agent-browser/
│   ├── btop/
│   ├── commitlint/
│   ├── git/
│   │   ├── hooks/
│   │   │   ├── audit-lockfile     # block known vulnerabilities
│   │   │   ├── check-autosquash   # block fixup and squash commits
│   │   │   ├── check-comments     # block new code comments by agents
│   │   │   ├── check-workflows    # lint github workflows
│   │   │   ├── commit-msg         # check the commit message
│   │   │   └── pre-push           # check scripts, format, paths, and secrets
│   ├── hex/
│   ├── homebrew/
│   ├── launchd/
│   │   ├── claude-jobs-prune      # delete old claude code job folders
│   │   ├── claude-remote-control  # control claude code from another device
│   │   └── ssh-add                # load the ssh key at login
│   ├── lazygit/
│   ├── mole/
│   ├── nodenv/
│   ├── npm/
│   ├── nvim/
│   ├── rex/
│   ├── rubocop/
│   ├── terminal-browser/
│   ├── vim/
│   └── zsh/
│       ├── functions/
│       │   ├── ask                # ask a model one quick question
│       │   ├── compinit           # start completions faster
│       │   ├── lss                # show the size of each subfolder
│       │   ├── mkdircd            # create a folder and go to it
│       │   └── rmm                # delete all folders with a name
│       ├── plugins/
│       │   ├── brewfile/          # keep the brewfile in sync
│       │   ├── completions/       # cache completions of other tools
│       │   ├── git-shortcuts/     # short alias for each git alias
│       │   ├── google/            # search google
│       │   ├── launchd/           # install and repair launch agents
│       │   ├── lts/               # install the latest runtimes
│       │   ├── mole/              # docker cleanup and app uninstalls
│       │   ├── name-check/        # check if a project name is free
│       │   ├── npm-global/        # record global npm packages
│       │   ├── plugin/            # load and update zsh plugins
│       │   └── quarantine/        # manage the macos quarantine attribute
│       ├── themes/
│       │   ├── host               # user, host, and folder
│       │   ├── shell              # zsh version only
│       │   └── squanchy           # git, runtimes, and updates (active)
│       ├── aliases                # short commands
│       ├── directories            # short folder names, such as ~dev
│       └── title                  # current folder in the terminal title
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── agent_task             # task for a coding agent
│   │   ├── bug_report             # something does not work
│   │   ├── config                 # allow blank issues
│   │   └── maintenance            # updates and refactoring
│   └── workflows/
│       ├── codeql                 # security scan
│       └── update-skills          # weekly check for skill updates
└── .pi/agent/
    └── extensions/
        ├── guards/                # run the shared hooks and permissions
        ├── inbox/                 # messages between sessions
        ├── memory/                # load and sync the shared memory
        ├── name-session/          # give each session a short name
        ├── router/                # pick a model by task and quota
        ├── web-fetch/             # read a web page, pdf, or json file
        └── ask-user-question      # ask with choices
```

## Installation

Choose one mode:

- **Upstream**: the home folder becomes a Git repository and `git pull` gets the changes.
- **Single**: the files are copied once, all or only some areas. The home folder gets no Git repository and no updates.

### With an agent

Send the following to your coding agent:

```text
Follow https://raw.githubusercontent.com/guello/dotfiles/main/.github/INSTALL.md.
```

The agent follows [INSTALL.md](INSTALL.md) to compare the repository with the current machine and proposes a plan.

### Manual setup

1. Install [Homebrew](https://brew.sh):

   ```sh
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```

2. Get the files.

   **Upstream**: add the files that your home folder does not have. Your own files stay as they are.

   ```sh
   cd ~
   git init -b main
   git remote add origin https://github.com/guello/dotfiles.git
   git fetch origin main
   git reset origin/main
   git branch --set-upstream-to=origin/main
   git restore $(git ls-files --deleted)
   ```

   `git status` then lists your files that differ from mine. To replace one, run `git restore <file>`, which discards your version.

   **Single**: clone the repository into another folder and copy the files that you want.

   > [!IMPORTANT]
   > In both modes, before you open a new shell, turn off the [launch agents](/.config/launchd) that you do not want. Also move your existing tool settings: `.zshenv` sets `XDG_CONFIG_HOME`, so tools such as pnpm look for settings and logins in `~/.config`.

3. Install [Oh My Zsh](https://ohmyz.sh) with autosuggestions and syntax highlighting:

   ```sh
   KEEP_ZSHRC=yes RUNZSH=no sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/HEAD/tools/install.sh)"
   git clone https://github.com/zsh-users/zsh-autosuggestions.git ~/.config/zsh/plugins/zsh-autosuggestions
   git clone https://github.com/zsh-users/zsh-syntax-highlighting.git ~/.config/zsh/plugins/zsh-syntax-highlighting
   exec zsh -l
   ```

4. Sign in to the App Store, then install the packages and the runtimes:

   ```sh
   brew global
   lts install
   ```

5. Install the agent harnesses:

   ```sh
   curl -fsSL https://claude.ai/install.sh | bash -s latest
   curl -fsSL https://pi.dev/install.sh | sh
   ```

## After the installation

### SSH and Git

Create the device SSH key and copy it:

```sh
ssh-keygen -t ed25519 -C "<comment>"
ssh-add --apple-use-keychain ~/.ssh/id_ed25519
tr -d '\n' < ~/.ssh/id_ed25519.pub | pbcopy
```

Add it to [GitHub](https://github.com/settings/ssh/new) as an authentication and signing key. Do the same for [GitLab](https://gitlab.com/-/profile/keys) and any other Git service.

Set your Git identity and enable the [checks](/.config/git/README.md#hooks):

```sh
touch ~/.gitconfig
git config --global user.name "<name>"
git config --global user.email "<email>"
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git -C ~ config core.hooksPath .config/git/hooks
git -C ~ config include.path ../.pi/agent/.gitconfig
```

To verify your own signatures, add your key to the trusted keys:

```sh
echo "<email> $(cat ~/.ssh/id_ed25519.pub)" >> ~/.config/git/allowed_signers
```

### agent-browser

[agent-browser](https://agent-browser.dev) reads its settings only from `~/.agent-browser`. Link the file there:

```sh
mkdir -p ~/.agent-browser
ln -s ../.config/agent-browser/config.json ~/.agent-browser/config.json
```

### Agent memory

Claude Code and Pi share their memory in a private Git repository. Clone it:

```sh
git clone git@github.com:<owner>/<repository>.git ~/.agents/memory
```

The hooks of the [`agent-memory` skill](/.agents/skills/agent-memory) synchronize the notes at session start and end.

### Cloud agents

The instructions of the Claude cloud agents (global, projects, and scheduled tasks) are in a private Git repository. Clone it:

```sh
git clone git@github.com:<owner>/<repository>.git ~/.agents/cloud
```

Each scheduled task reads its file from GitHub, so a change takes effect after you push it. Paste the global and project instructions into claude.ai after each change.

### Hex

[Hex](https://anoma.ly/hex) does not automatically read the settings from `~/.config`. Load them once:

```sh
hex settings apply ~/.config/hex/settings.json
```

> [!IMPORTANT]
> These settings record each meeting automatically. To choose before each call, set `meetings.default_policy` to `ask`.

Then open Hex, download the speech model, connect the calendar, and add your names and terms with `hex vocabulary add <term>`.

### iCloud Drive

`Downloads`, `Movies`, `Music`, and `Pictures` are in iCloud Drive. Photos, Music, TV, and iMovie libraries are in `~/Library`.

> [!CAUTION]
> This snippet replaces each folder with a symbolic link. Make a backup first. The terminal needs Full Disk Access, in `System Settings > Privacy & Security`.

<details>
<summary>Show the snippet</summary>

```sh
typeset -A app_libraries=(
  Movies   ~/Library/Movies
  Music    ~/Library/Music
  Pictures ~/Library/Photos
)

for folder in Downloads Movies Music Pictures; do
  cloud_folder=~/Library/Mobile\ Documents/com~apple~CloudDocs/$folder
  library_folder=$app_libraries[$folder]
  mkdir -p $cloud_folder ${library_folder:-$cloud_folder}
  if [[ -d ~/$folder && ! -L ~/$folder ]]; then
    for entry in ~/$folder/*(DN); do
      target=$cloud_folder
      case $entry in
        (*.photoslibrary|*.musiclibrary|*.tvlibrary|*/Photo\ Booth\ Library|*/Media.localized|*/TV|*/Automatically\ Add\ to\ *|*/.Media\ Preferences.plist) target=${library_folder:-$cloud_folder} ;;
        (*.imovielibrary) target=${library_folder:-$cloud_folder}/iMovie ;;
      esac
      mkdir -p $target && mv "$entry" $target/
    done
    chmod -N ~/$folder && rmdir ~/$folder
  fi
  ln -sfn ${cloud_folder#$HOME/} ~/$folder
done
```

</details>

## License

[MIT](LICENSE)
