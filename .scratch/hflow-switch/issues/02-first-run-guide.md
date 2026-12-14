---
id: "02"
blocked-by: []
---

# 02: 未就绪引导端到端

**What to build:** 打开开关但运行时未就绪时，给一次引导：说清缺什么，给一条可复制的安装命令。命令来自本机 `~/.config/herdr-app/hflow.json` 的 `installCommand`；没有该文件就只说未安装，不出现任何地址。已引导状态持久化，运行时就绪后清除，移除后能再次引导。探测 = CLI 可用且两个 mod 目录都在；`herdr-app check` 期间不探测。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] 未就绪 + 开关开 → 出现一次引导
- [x] 有配置文件时能复制到完整命令；没有时只说未安装
- [x] 重启窗口后不重复弹；运行时就绪后不再弹
- [x] 运行时被移除后能再次引导
- [x] 只有 CLI、没有 mod 时也判为未就绪
- [x] 判定模块带 node 用例，覆盖三态 × 就绪/未就绪 × 已引导/未引导

## Comments

2026-12-14 由 ee 实现，已核对。

- 纯模块 `along-chrome/hflow-guide.js`：`evaluateHflowGuide` / `probeHflowReady` / `readInstallCommand` / `buildGuideTarget`。
- 触发：`checking()` 直接返回；`switchValue !== lastSwitch` 且为 `true` 时异步探测（冷启动开关已开也会触发）。
- 已引导标志 `shared("along.hflow.guided")`，就绪后清除。
- `along-menu` 新增 `copy` 动作与可选 title/message 头部。
- 核对：`herdr-app check along/mods/along-chrome` 与 `along-menu` 均 passed。
