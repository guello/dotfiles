local Text = require("which-key.text")
local Win = require("which-key.win")
local view = require("which-key.view")

local M = {}

local path = vim.fn.stdpath("config") .. "/cheatsheet.txt"
local pane, footer
local on_key = vim.api.nvim_create_namespace("cheatsheet")

local function columns()
  local ret = { {} }
  for line in io.lines(path) do
    local keys, desc = line:match("^%s+(.-)%s%s+(.+)$")
    if line == "---" then
      ret[#ret + 1] = {}
    else
      table.insert(ret[#ret], keys and { keys = keys, desc = desc } or { heading = line })
    end
  end
  for _, items in ipairs(ret) do
    while items[1].heading == "" do
      table.remove(items, 1)
    end
    while items[#items].heading == "" do
      table.remove(items)
    end
  end
  return ret
end

local function render_column(items)
  local key_width = 0
  for _, item in ipairs(items) do
    key_width = math.max(key_width, #(item.keys or ""))
  end
  local text = Text.new()
  for _, item in ipairs(items) do
    text:nl()
    if item.heading then
      text:append((" "):rep(key_width + 4) .. item.heading, "WhichKeyGroup")
    else
      text:append((" "):rep(2 + key_width - #item.keys) .. item.keys, "WhichKey")
      text:append("  " .. item.desc .. "  ", "WhichKeyDesc")
    end
  end
  return text
end

local function side_by_side(texts)
  local text = Text.new()
  local height = 0
  for _, column in ipairs(texts) do
    height = math.max(height, column:height())
  end
  for row = 1, height do
    text:nl()
    local column_end = 0
    for _, column in ipairs(texts) do
      text:append((" "):rep(column_end - text:col({ display = true })))
      text:append(column._lines[row] or {})
      column_end = column_end + column:width()
    end
  end
  return text
end

local function sheet()
  local cols = columns()
  local text = side_by_side(vim.tbl_map(render_column, cols))
  if text:width() + 4 <= vim.o.columns then
    return text
  end
  local stacked = {}
  for i, items in ipairs(cols) do
    if i > 1 then
      stacked[#stacked + 1] = { heading = "" }
    end
    vim.list_extend(stacked, items)
  end
  return render_column(stacked)
end

local function help(width)
  local keys = Text.new()
  keys:append(view.format("<Esc>"), "WhichKey"):append(" close", "WhichKeySeparator"):append("  ")
  keys:append(view.format("<BS>"), "WhichKey"):append(" back", "WhichKeySeparator")
  local text = Text.new()
  text:append((" "):rep(math.floor((width - keys:width()) / 2)))
  text:append(keys._lines[1])
  return text
end

local function menu_is_open()
  return view.view ~= nil and view.view:valid()
end

function M.close()
  vim.on_key(nil, on_key)
  if pane then
    pane:hide()
    footer:hide()
    pane, footer = nil, nil
  end
end

local function open()
  if not vim.uv.fs_stat(path) then
    vim.notify("No cheatsheet: create " .. vim.fn.fnamemodify(path, ":~"), vim.log.levels.WARN)
    return
  end
  local text = sheet()
  local width = text:width()
  local height = math.min(text:height() + 1, vim.o.lines - 5)
  pane = Win.new({
    title = { { " Cheatsheet ", "WhichKeyTitle" } },
    border = "rounded",
    width = width,
    height = height,
    row = 1,
    col = vim.o.columns - width - 3,
    zindex = 900,
  })
  pane.opts.focusable = true
  pane:show()
  text:render(pane.buf)
  footer = Win.new()
  footer:show({
    relative = "win",
    win = pane.win,
    row = height - 1,
    col = 0,
    width = width,
    height = 1,
    zindex = 901,
    border = "none",
  })
  help(width):render(footer.buf)

  vim.on_key(function(_, typed)
    if vim.api.nvim_get_mode().mode ~= "n" or menu_is_open() then
      return
    end
    local key = vim.fn.keytrans(typed)
    if key == "<Esc>" or key == "<BS>" then
      vim.schedule(function()
        M.close()
        if key == "<BS>" then
          require("which-key").show({ keys = "<leader>" })
        end
      end)
      return ""
    end
  end, on_key)
end

function M.toggle()
  if pane then
    M.close()
  else
    open()
  end
end

vim.api.nvim_create_autocmd("VimResized", {
  callback = function()
    if pane then
      M.close()
      open()
    end
  end,
})

return M
