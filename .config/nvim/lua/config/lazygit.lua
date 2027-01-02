local palette = require("config.palette")

local M = {}

local config_file = vim.fn.stdpath("cache") .. "/lazygit-icons.json"

local function icon(category, name)
  local glyph, hl = require("mini.icons").get(category, name)
  local fg = vim.api.nvim_get_hl(0, { name = hl, link = false }).fg
  return fg and { icon = glyph, color = ("#%06x"):format(fg) } or nil
end

local function repo_icons(cwd)
  local icons = vim.empty_dict()
  local git = { "git", "-C", cwd, "ls-files", "-z", "--full-name", "-co", "--exclude-standard", ":/" }
  for path in (vim.system(git):wait().stdout or ""):gmatch("%Z+") do
    local name = vim.fs.basename(path)
    icons[name] = icons[name] or icon("file", name)
    for folder in path:gmatch("([^/]+)/") do
      icons[folder] = icons[folder] or icon("directory", folder)
    end
  end
  return icons
end

local function write_config(cwd, colors)
  local gui = {
    customIcons = { filenames = repo_icons(cwd) },
    theme = { authorColors = { ["*"] = colors.muted } },
  }
  vim.fn.writefile({ vim.json.encode({ gui = gui }) }, config_file)
  local files = vim.split(vim.env.LG_CONFIG_FILE or vim.fn.expand("~/.config/lazygit/config.yml"), ",")
  if not vim.list_contains(files, config_file) then
    table.insert(files, config_file)
  end
  vim.env.LG_CONFIG_FILE = table.concat(files, ",")
end

function M.open(cwd)
  local colors = palette[palette.colorschemes[vim.o.background]]
  write_config(cwd, colors)
  local ansi = { colors.git_deleted, colors.git_added, colors.git_modified, colors.accent, colors.func, colors.docs }
  for i, color in ipairs(ansi) do
    vim.g["terminal_color_" .. i] = color
  end
  Snacks.lazygit({ cwd = cwd })
  for i in ipairs(ansi) do
    vim.g["terminal_color_" .. i] = nil
  end
end

return M
