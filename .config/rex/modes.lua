-- Resize
rex.mode("resize", { exclusive = true })
rex.bind("cmd+r", "client.mode.enter", { name = "resize" })
for _, d in ipairs({ "left", "right", "up", "down" }) do
  rex.bind("resize/" .. d, "pane.resize", { direction = d, amount = 1 })
  rex.bind("resize/shift+" .. d, "pane.resize", { direction = d, amount = 5 })
end
rex.bind("resize/shift+0", "pane.balance")
rex.bind("resize/enter", "client.mode.exit")
