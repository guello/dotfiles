# guello/dotfiles

Portable, version-controlled macOS setup including tools for Zsh, Homebrew, SSH, Node.js, AI agents, and more.

> [!WARNING]
> This setup is highly opinionated. Fork it, read it, and remove what you do not want or need. Use everything at your own risk.

## What is inside

- **[Tracked home folder](/.gitignore)**: the root `.gitignore` ignores everything but the allowed paths.
- **[Homebrew](/.homebrew/Brewfile)**: one managed, synchronized Brewfile for formulae, casks, and App Store apps.
- **[Zsh](/.zsh)**: Oh My Zsh setup with [custom plugins and themes](/.zsh/README.md).
- **[Runtimes](/.zsh/plugins/lts)**: Node.js, Python, and Ruby managed with [lts](/.zsh/plugins/lts), nodenv, pyenv, and rbenv.
- **[npm](/.npm/package.json)**: a tracked `package.json` for global packages. Each new Node.js version that nodenv installs gets the same packages.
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

2. Install [Oh My Zsh](https://ohmyz.sh) with autosuggestions and syntax highlighting:

   ```sh
   KEEP_ZSHRC=yes RUNZSH=no sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/HEAD/tools/install.sh)"
   git clone https://github.com/zsh-users/zsh-autosuggestions.git ~/.zsh/plugins/zsh-autosuggestions
   git clone https://github.com/zsh-users/zsh-syntax-highlighting.git ~/.zsh/plugins/zsh-syntax-highlighting
   exec zsh -l
   ```

3. Sign in to the App Store, then install the packages and the runtimes:

   ```sh
   brew global
   lts install
   ```

4. Install the agent harnesses:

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

Set your Git identity and enable the [checks](#git-checks):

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

### Agent memory

Claude Code and Pi share their memory in a private Git repository. Clone it:

```sh
git clone git@github.com:<owner>/<repository>.git ~/.agents/memory
```

The [`sync-memory` hook](/.agents/hooks/sync-memory.sh) synchronizes the notes at session start and end.

### Zed

Install the [Zsh extension](/.config/zed/extensions/zsh), which highlights Zsh files without the Bash language server and its ShellCheck warnings. In Zed, run `zed: install dev extension` from the command palette and choose `~/.config/zed/extensions/zsh`.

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

### Electron apps

Electron apps beep on the `^⌘` arrow keys ([issue](https://github.com/electron/electron/issues/2617#issuecomment-571447707)). To prevent it, create `~/Library/KeyBindings/DefaultKeyBinding.dict` and restart the machine:

```text
{
  "@^\UF701" = "noop:";
  "@^\UF702" = "noop:";
  "@^\UF703" = "noop:";
  "@~^\UF701" = "noop:";
}
```

## Git checks

- **[commit-msg](/.config/git/hooks/commit-msg)** and **[pre-push](/.config/git/hooks/pre-push)** check the messages, scripts, format, and secrets.
- **[lint-workflows](/.config/git/hooks/lint-workflows)** checks the pushed GitHub workflows in all repositories.
- **[audit-lockfile](/.config/git/hooks/audit-lockfile)** prevents a push that adds known vulnerabilities to `pnpm-lock.yaml`.

To enable the lockfile audit:

```ini
[includeIf "gitdir:~/Developer/@<owner>/"]
  path = ~/.config/git/osv.gitconfig
```

## License

[MIT](LICENSE)
