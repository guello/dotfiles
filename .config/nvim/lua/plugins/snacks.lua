local quick_open = {
  layout = {
    hidden = { "preview" },
    layout = {
      backdrop = false,
      row = 1,
      width = 0.4,
      min_width = 80,
      height = 0.4,
      border = "none",
      box = "vertical",
      { win = "input", height = 1, border = true, title = "{title} {live} {flags}", title_pos = "center" },
      { win = "list", border = "hpad" },
      { win = "preview", title = "{preview}", border = true },
    },
  },
}

local git_kinds = {
  A = "Added",
  C = "Copied",
  D = "Deleted",
  M = "Modified",
  R = "Renamed",
  T = "Modified",
  ["?"] = "Untracked",
  ["!"] = "Ignored",
}

local function git_status_hl(xy)
  if require("snacks.picker.source.git").git_status(xy).unmerged then
    return "SnacksPickerGitStatusUnmerged"
  end
  local kind = git_kinds[xy:sub(2, 2)] or git_kinds[xy:sub(1, 1)]
  return kind and "SnacksPickerGitStatus" .. kind or "SnacksPickerGitStatus"
end

local function file_colored_by_git_status(item, picker)
  if item.status then
    item.filename_hl = git_status_hl(item.status)
  end
  local chunks = Snacks.picker.format.file(item, picker)
  for _, chunk in ipairs(chunks) do
    if item.type == "link" and vim.startswith(chunk[2] or "", "MiniIcons") then
      chunk[2] = "MiniIconsPurple"
    end
    if chunk[2] == "SnacksPickerTree" then
      chunk[1] = chunk[1]:gsub("  ", " ")
    end
  end
  return chunks
end

local explorer_root

local function explorer_with_fresh_git_status(opts, ctx)
  if ctx.filter.cwd ~= explorer_root then
    explorer_root = ctx.filter.cwd
    require("snacks.explorer.git").refresh(explorer_root)
  end
  return require("snacks.picker.source.explorer").explorer(opts, ctx)
end

local home = vim.fs.normalize("~")
local notes = home .. "/.notes"

local function with_notes_at_home(source)
  return function(opts, ctx)
    if not opts.dirs and ctx.filter.cwd == home and vim.uv.fs_stat(notes) then
      opts = setmetatable({ dirs = { home, notes } }, { __index = opts })
    end
    return require("snacks.picker.source." .. source)[source](opts, ctx)
  end
end

local mode_names =
  { v = "visual", x = "visual", s = "select", o = "operator", i = "insert", c = "command", t = "terminal" }

local noise = { "^:help ", "^which_key_ignore$", " action for ", "^MiniPairs " }

local function is_noise(desc)
  return desc == "" or vim.iter(noise):any(function(pattern)
    return desc:find(pattern) ~= nil
  end)
end

local function spell_key(key)
  local name = key:match("^<(.+)>$")
  if not name then
    return key
  end
  return (name:gsub("^C%-", "Ctrl-"):gsub("M%-", "Alt-"):gsub("S%-", "Shift-"))
end

local function described_once(item, ctx)
  local map = item.item
  local desc = map.desc or ""
  local id = map.lhs .. "\0" .. desc
  ctx.meta.seen = ctx.meta.seen or {}
  if is_noise(desc) or ctx.meta.seen[id] then
    return false
  end
  ctx.meta.seen[id] = true
  local lhs = Snacks.util.normkey(map.lhs)
  item.shortcut = table.concat(vim.tbl_map(spell_key, require("which-key.util").keys(lhs)), " ")
  item.text = table.concat({ item.shortcut, lhs, desc }, " ")
end

local function shortcut_and_description(item)
  local map = item.item
  local align = Snacks.picker.util.align
  local icon, icon_hl = require("which-key.icons").get({ keymap = map, desc = map.desc })
  return {
    { align(icon or "", 3), icon_hl },
    { align(item.shortcut, 20), "SnacksPickerKeymapLhs" },
    { " " },
    { map.desc },
    { "  " },
    { mode_names[map.mode] or "", "SnacksPickerComment" },
  }
end

local open_and_stay = { { "confirm", "focus_list" } }

local function is_active_project(item)
  return not item.file:find("/.archive/", 1, true)
end

return {
  "folke/snacks.nvim",
  opts = {
    dashboard = {
      sections = {
        { section = "keys", gap = 1, padding = 1 },
        { section = "startup" },
      },
    },
    lazygit = {
      theme = {
        selectedLineBgColor = { bg = "SnacksPickerListCursorLine" },
        unstagedChangesColor = { fg = "SnacksPickerGitStatusDeleted" },
      },
      win = { width = 0, height = 0 },
    },
    notifier = { top_down = false },
    picker = {
      icons = {
        git = {
          staged = "",
          added = "",
          deleted = "",
          ignored = "",
          modified = "",
          renamed = "",
          unmerged = "",
        },
      },
      sources = {
        explorer = {
          finder = explorer_with_fresh_git_status,
          hidden = true,
          ignored = true,
          exclude = { ".DS_Store", ".localized", ".*_history" },
          format = file_colored_by_git_status,
          formatters = { file = { git_status_hl = false } },
          icons = { tree = { vertical = "│", middle = "│", last = "│" } },
          layout = {
            preset = "sidebar",
            preview = false,
            auto_hide = { "input" },
            layout = { width = 36, min_width = 36 },
          },
          win = {
            list = {
              keys = {
                ["<C-\\>"] = "explorer_close_all",
                ["<CR>"] = open_and_stay,
                ["<2-LeftMouse>"] = open_and_stay,
                l = open_and_stay,
              },
            },
          },
        },
        files = { layout = quick_open.layout, finder = with_notes_at_home("files") },
        grep = { finder = with_notes_at_home("grep") },
        buffers = quick_open,
        recent = quick_open,
        smart = quick_open,
        projects = {
          layout = quick_open.layout,
          dev = { "~/Developer" },
          max_depth = 4,
          patterns = { ".git" },
          transform = is_active_project,
        },
        keymaps = {
          layout = quick_open.layout,
          format = shortcut_and_description,
          transform = described_once,
          matcher = { sort_empty = true },
          sort = { fields = { "score:desc", "shortcut" } },
        },
      },
    },
  },
}
