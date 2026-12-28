local folder_glyphs = {
  [".Trash"] = "󱧴",
  [".agents"] = "󱁽",
  [".claude"] = "󱁿",
  [".codex"] = "󱁿",
  [".copilot"] = "󱁿",
  [".gnupg"] = "󰢬",
  [".homebrew"] = "󱧺",
  [".next"] = "󱧼",
  [".npm"] = "",
  [".ssh"] = "󰢬",
  [".turbo"] = "󱧼",
  [".zed"] = "󱁿",
  Developer = "󰴉",
  apps = "󱧼",
  assets = "󱧺",
  coverage = "󱞊",
  dist = "󱧼",
  homebrew = "󱧺",
  hooks = "󱁽",
  images = "󰉏",
  npm = "",
  out = "󱧼",
  packages = "󰲂",
  public = "󱧰",
  scripts = "󱁿",
  utils = "󰲂",
}

local folder_colors = {
  [".Trash"] = "MiniIconsRed",
  [".git"] = "MiniIconsOrange",
}

local git = { glyph = "󰊢", hl = "MiniIconsGit" }
local shell = { glyph = "", hl = "MiniIconsGrey" }
local claude = { glyph = "", hl = "MiniIconsClaude" }
local npm = { glyph = "󰛷", hl = "MiniIconsNpm" }
local readme = { glyph = "", hl = "MiniIconsDocs" }
local markdown = { glyph = "󰍔", hl = "MiniIconsDocs" }
local docs = { hl = "MiniIconsDocs" }

local filetype_icons = {
  asciidoc = docs,
  bash = shell,
  csh = shell,
  fish = shell,
  git = git,
  gitattributes = git,
  gitcommit = git,
  gitconfig = git,
  gitignore = git,
  gitrebase = git,
  gitsendemail = git,
  markdown = markdown,
  pandoc = markdown,
  rst = docs,
  sh = shell,
  tcsh = shell,
  zsh = shell,
}

local file_icons = {
  [".bash_profile"] = shell,
  [".bashrc"] = shell,
  [".claude.json"] = claude,
  [".git"] = git,
  [".gitkeep"] = git,
  [".keep"] = git,
  [".npmrc"] = npm,
  [".zshrc"] = shell,
  ["CLAUDE.md"] = claude,
  README = readme,
  ["README.md"] = readme,
  ["README.txt"] = readme,
  npmrc = npm,
}

return {
  "nvim-mini/mini.icons",
  opts = function(_, opts)
    opts.directory = {}
    for _, name in ipairs(vim.list_extend(vim.tbl_keys(folder_glyphs), require("mini.icons").list("directory"))) do
      opts.directory[name] = { glyph = folder_glyphs[name], hl = folder_colors[name] or "MiniIconsAzure" }
    end
    opts.extension = { gitconfig = git, mdx = markdown }
    opts.file = vim.tbl_extend("force", opts.file, file_icons)
    for _, name in ipairs({ "CHANGELOG", "CODE_OF_CONDUCT", "CONTRIBUTING", "LICENSE", "NEWS", "TODO" }) do
      opts.file[name] = docs
      opts.file[name .. ".md"] = docs
    end
    opts.file["LICENSE.txt"] = docs
    opts.filetype = vim.tbl_extend("force", opts.filetype, filetype_icons)
  end,
}
