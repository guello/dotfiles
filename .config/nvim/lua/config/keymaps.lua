-- Save with formatting
vim.keymap.set({ "i", "x", "n", "s" }, "<C-s>", "<cmd>w<cr>", { desc = "Save with formatting" })

-- Sort line ascending
vim.keymap.set("x", "<F9>", ":sort<CR>", { desc = "Sort lines ascending" })

-- Motion and selection
local motions = {
  ["<M-Left>"] = { "<C-Left>", "Word left" },
  ["<M-S-Left>"] = { "<C-S-Left>", "Select word left" },
  ["<D-Left>"] = { "<Home>", "Line start" },
  ["<D-Right>"] = { "<End>", "Line end" },
  ["<D-S-Left>"] = { "<S-Home>", "Select to line start" },
  ["<D-S-Right>"] = { "<S-End>", "Select to line end" },
  ["<D-Up>"] = { "<C-Home>", "File start" },
  ["<D-Down>"] = { "<C-End>", "File end" },
  ["<D-S-Up>"] = { "<C-S-Home>", "Select to file start" },
  ["<D-S-Down>"] = { "<C-S-End>", "Select to file end" },
}

for lhs, rhs in pairs(motions) do
  vim.keymap.set({ "i", "s", "v", "n" }, lhs, rhs[1], { desc = rhs[2] })
end

local word_end = "<Cmd>call search('\\>', 'cW')<CR>"
vim.keymap.set({ "i", "s", "v", "n" }, "<M-Right>", "<Right>" .. word_end, { desc = "Word right" })
vim.keymap.set({ "i", "s", "n" }, "<M-S-Right>", "<S-Right>" .. word_end .. "<C-g>", { desc = "Select word right" })
vim.keymap.set("v", "<M-S-Right>", "<S-Right>" .. word_end, { desc = "Select word right" })

local function collapse_selection(edge)
  return function()
    local edges = { vim.fn.getpos("v"), vim.fn.getpos(".") }
    table.sort(edges, function(a, b)
      return a[2] < b[2] or (a[2] == b[2] and a[3] < b[3])
    end)
    return ("<Esc><Cmd>call cursor(%d, %d)<CR>"):format(edges[edge][2], edges[edge][3])
  end
end

vim.keymap.set({ "x", "s" }, "<Left>", collapse_selection(1), { expr = true, desc = "Go to selection start" })
vim.keymap.set({ "x", "s" }, "<Right>", collapse_selection(2), { expr = true, desc = "Go to selection end" })

-- Move lines
vim.keymap.set({ "n", "i", "v" }, "<M-Up>", "<A-k>", { remap = true, desc = "Move Up" })
vim.keymap.set({ "n", "i", "v" }, "<M-Down>", "<A-j>", { remap = true, desc = "Move Down" })

-- Copy lines
local function copy_lines(address)
  return function()
    local col = vim.api.nvim_win_get_cursor(0)[2]
    vim.cmd("copy " .. address)
    vim.api.nvim_win_set_cursor(0, { vim.api.nvim_win_get_cursor(0)[1], col })
  end
end

vim.keymap.set({ "n", "i" }, "<M-S-Up>", copy_lines(".-1"), { desc = "Copy Up" })
vim.keymap.set({ "n", "i" }, "<M-S-Down>", copy_lines("."), { desc = "Copy Down" })
vim.keymap.set("v", "<M-S-Up>", ":copy '<-1<CR>gv", { desc = "Copy Up" })
vim.keymap.set("v", "<M-S-Down>", ":copy '><CR>gv", { desc = "Copy Down" })

-- Close files
vim.keymap.set("n", "<leader>ba", function()
  for _, info in ipairs(vim.fn.getbufinfo({ buflisted = 1 })) do
    if vim.api.nvim_buf_is_valid(info.bufnr) then
      Snacks.bufdelete(info.bufnr)
    end
  end
end, { desc = "Delete All Buffers" })

-- Preview Markdown
local previews = {}

local function toggle_github_preview()
  local file = vim.api.nvim_buf_get_name(0)
  if previews[file] then
    vim.fn.jobstop(previews[file])
    previews[file] = nil
    return
  end
  local failure, job
  job = vim.fn.jobstart({ "gh", "markdown-preview", file }, {
    on_stderr = function(_, lines)
      for _, line in ipairs(lines) do
        local render_error = line:match("Error: .*stderr: (.+)")
        if render_error then
          vim.notify("GitHub preview: " .. render_error, vim.log.levels.ERROR)
        elseif line:find("unknown command", 1, true) then
          failure = "install it with `gh extension install yusukebe/gh-markdown-preview`"
        end
      end
    end,
    on_exit = function(_, code)
      if previews[file] == job then
        previews[file] = nil
        vim.notify("GitHub preview: " .. (failure or "stopped with exit code " .. code), vim.log.levels.ERROR)
      end
    end,
  })
  previews[file] = job
end

Snacks.keymap.set("n", "<leader>cp", toggle_github_preview, { ft = "markdown", desc = "GitHub Preview" })

-- Search in files
vim.keymap.set("n", "<leader>sf", function()
  require("grug-far").open({
    transient = true,
    windowCreationCommand = "topleft 60vsplit",
    engines = { ripgrep = { extraArgs = "--context=1 --smart-case" } },
  })
end, { desc = "Search in Files" })

-- Cheatsheet
vim.keymap.set("n", "<leader>k", function()
  require("config.cheatsheet").toggle()
end, { desc = "Cheatsheet" })

-- Lazygit
vim.keymap.set("n", "<leader>gg", function()
  require("config.lazygit").open(LazyVim.root.git())
end, { desc = "Lazygit (Root Dir)" })

vim.keymap.set("n", "<leader>gG", function()
  require("config.lazygit").open(vim.fn.getcwd())
end, { desc = "Lazygit (cwd)" })
