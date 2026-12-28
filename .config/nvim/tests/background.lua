local colorschemes = require("config.palette").colorschemes
local settle_ms = 500
local loads = 0
local failures = {}

vim.api.nvim_create_autocmd("ColorScheme", {
  callback = function()
    loads = loads + 1
  end,
})

local function finish()
  print(#failures == 0 and "ok" or table.concat(failures, "\n"))
  vim.cmd(#failures == 0 and "qa!" or "cq!")
end

local function switch(backgrounds)
  local background = table.remove(backgrounds, 1)
  if not background then
    return finish()
  end
  loads = 0
  vim.o.background = background
  vim.defer_fn(function()
    if vim.g.colors_name ~= colorschemes[background] then
      table.insert(failures, ("%s: loaded %s"):format(background, vim.g.colors_name))
    end
    if loads < 1 or loads > 2 then
      table.insert(failures, ("%s: %d colorscheme loads, expected 1 or 2"):format(background, loads))
    end
    switch(backgrounds)
  end, settle_ms)
end

vim.defer_fn(function()
  local first = vim.o.background == "dark" and "light" or "dark"
  local second = first == "dark" and "light" or "dark"
  switch({ first, second, first })
end, settle_ms)
