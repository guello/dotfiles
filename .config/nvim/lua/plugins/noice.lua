return {
  "folke/noice.nvim",
  opts_extend = { "routes" },
  opts = {
    cmdline = { view = "cmdline" },
    views = { cmdline_input = { view = "cmdline" } },
    routes = {
      {
        filter = { event = "notify", any = { { find = "^Explorer view: " }, { find = "^History view: " } } },
        opts = { skip = true },
      },
    },
  },
}
