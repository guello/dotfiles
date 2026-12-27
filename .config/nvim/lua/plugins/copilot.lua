return {
  "zbirenbaum/copilot.lua",
  event = function()
    return { "InsertEnter" }
  end,
  opts = { filetypes = { yaml = true } },
}
