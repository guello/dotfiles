return {
  "petertriho/nvim-scrollbar",
  dependencies = { "lewis6991/gitsigns.nvim" },
  opts = {
    providers = { gitsigns = true },
    scrollbar = {
      layout = { columns = { { "track", "marks", "thumb" } } },
      thumb = { text = "▐", blend = 0 },
    },
  },
}
