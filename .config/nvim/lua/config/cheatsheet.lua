local Text = require("which-key.text")
local Win = require("which-key.win")
local icons = require("which-key.icons")
local view = require("which-key.view")

local M = {}

local pane, footer
local on_key = vim.api.nvim_create_namespace("cheatsheet")

local function rows()
  local icon, icon_hl
  local ret = {}
  for line in io.lines(vim.fn.stdpath("config") .. "/cheatsheet.txt") do
    local keys, desc = line:match("^%s+(.-)%s%s+(.+)$")
    if keys then
      ret[#ret + 1] = { keys = keys, desc = desc, icon = icon, icon_hl = icon_hl }
    else
      icon, icon_hl = icons.get({ desc = line:lower() })
      ret[#ret + 1] = { heading = line }
    end
  end
  return ret
end

local function sheet()
  local items = rows()
  local key_width = 0
  for _, item in ipairs(items) do
    key_width = math.max(key_width, #(item.keys or ""))
  end
  local text = Text.new()
  for _, item in ipairs(items) do
    if item.heading then
      text:append("  " .. item.heading, "WhichKeyGroup")
    else
      text:append((" "):rep(2 + key_width - #item.keys) .. item.keys, "WhichKey")
      text:append(" ➜ ", "WhichKeySeparator")
      text:append(vim.trim(item.icon or "") == "" and "  " or vim.trim(item.icon) .. " ", item.icon_hl)
      text:append(item.desc .. "  ", "WhichKeyDesc")
    end
    text:nl()
  end
  text:trim()
  return text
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
