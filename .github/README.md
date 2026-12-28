# guello/dotfiles

Portable, version-controlled macOS setup including tools for Zsh, Homebrew, SSH, Node.js, AI agents, and more.

> [!WARNING]
> This setup is highly opinionated. Fork it, read it, and remove what you do not want or need. Use everything at your own risk.

## What is inside

- **[Tracked home folder](/.gitignore)**: the root `.gitignore` ignores everything but the allowed paths.
- **[Homebrew](/.config/homebrew/Brewfile)**: one managed, synchronized Brewfile for formulae, casks, and App Store apps.
- **[Zsh](/.config/zsh)**: Oh My Zsh setup with custom plugins and themes.
- **[Runtimes](/.config/zsh/plugins/lts)**: Node.js, Python, and Ruby managed with nodenv, pyenv, and rbenv.
- **[npm](/.config/npm/package.json)**: a tracked `package.json` for global packages. Each new Node.js version that nodenv installs gets the same packages.
- **[Git](/.config/git)**: signed commits, `delta` diffs, checks before each push.
- **[AI agents](/.agents)**: one set of instructions, skills, and hooks for Claude Code, Codex, and Pi.
- **Editors**: [Zed](/.config/zed) for the GUI and [Neovim](/.config/nvim) for the terminal.
- **Terminal**: [Rex](/.config/rex) and [lazygit](/.config/lazygit).
- **[Launch agents](/.config/launchd)**: jobs that macOS starts at login or on a schedule.

## Installation

Choose one mode:

- **Upstream**: your home folder becomes a Git repository that tracks this one, so `git pull` gets my changes.
- **Single**: you copy the files one time, all or only some areas. Your home folder gets no Git repository and no updates.

### With an agent

Send the following to your coding agent:

```text
Follow https://raw.githubusercontent.com/guello/dotfiles/main/.github/INSTALL.md.
```

The agent follows [INSTALL.md](INSTALL.md) to compare the repository with your Mac and changes nothing before you approve its plan.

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
   curl -fsSL https://chatgpt.com/codex/install.sh | sh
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

### Codex

Link the shared settings to the system configuration:

```sh
sudo mkdir -p /etc/codex
sudo ln -sfn ~/.codex/settings.toml /etc/codex/config.toml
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

The [`sync-memory` hook](/.agents/hooks/sync-memory.sh) synchronizes the notes at session start and end.

### Cloud agents

The instructions of the Claude cloud agents (global, projects, and scheduled tasks) are in a private Git repository. Clone it:

```sh
git clone git@github.com:<owner>/<repository>.git ~/.agents/cloud
```

Each scheduled task reads its file from GitHub, so a change takes effect after you push it. Paste the global and project instructions into claude.ai after each change.

### Zed

Install the [Zsh extension](/.config/zed/extensions/zsh), which highlights Zsh files without the Bash language server and its ShellCheck warnings. In Zed, run `zed: install dev extension` from the command palette and choose `~/.config/zed/extensions/zsh`.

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
> This snippet replaces the folders with a symbolic link, make a backup first. The terminal needs Full Disk Access, in `System Settings > Privacy & Security`.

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
