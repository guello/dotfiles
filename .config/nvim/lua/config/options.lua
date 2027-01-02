-- Editor
vim.opt.relativenumber = false
vim.opt.conceallevel = 0
vim.opt.listchars:remove("trail")
vim.opt.guicursor = {
  "n-v-c-sm:block",
  "i-ci-ve:ver25-blinkwait0-blinkon400-blinkoff250",
  "r-cr-o:hor20",
  "t:hor20-blinkwait0-blinkon400-blinkoff250-TermCursor",
}
vim.opt.keymodel = "startsel,stopsel"
vim.opt.selectmode = "key"
vim.opt.selection = "exclusive"
vim.g.ai_cmp = false

-- Interface
vim.opt.numberwidth = 6
vim.opt.winbar = " "
vim.opt.report = 9999
vim.opt.mousescroll = "ver:1,hor:2"
vim.g.snacks_animate = false
vim.g.trouble_lualine = false

-- File associations
local git_hooks = {
  "applypatch-msg",
  "commit-msg",
  "fsmonitor-watchman",
  "p4-changelist",
  "p4-post-changelist",
  "p4-pre-submit",
  "p4-prepare-changelist",
  "post-applypatch",
  "post-checkout",
  "post-commit",
  "post-index-change",
  "post-merge",
  "post-receive",
  "post-rewrite",
  "post-update",
  "pre-applypatch",
  "pre-auto-gc",
  "pre-commit",
  "pre-merge-commit",
  "pre-push",
  "pre-rebase",
  "pre-receive",
  "prepare-commit-msg",
  "proc-receive",
  "push-to-checkout",
  "reference-transaction",
  "sendemail-validate",
}
local filenames = { ignore = "gitignore", NOTES = "markdown", TODO = "markdown" }
for _, hook in ipairs(git_hooks) do
  filenames[hook] = "sh"
end
vim.filetype.add({
  filename = filenames,
  extension = { todo = "markdown" },
  pattern = {
    [".*%.json%.lock"] = "json",
  },
})
vim.treesitter.language.register("yaml", { "yml" })
vim.treesitter.language.register("markdown", { "md" })
