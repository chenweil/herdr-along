---
id: "01"
blocked-by: []
---

# 01: 关闭时两块一起停

**What to build:** 开关关掉时侧栏板与右栏进度图一起消失，右栏不卡在进度图上；开关说明写上前置条件（需要 herdr-flow 0.20.0，先安装）。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] off 分支同时隐藏侧栏块与进度块
- [x] 关掉后右栏回到文件面板（若实测不回落，去掉进度块那一条并记录原因）
- [x] 开关默认仍为 `false`
- [x] 布局断言用例覆盖以上三条

## Comments

2026-12-14 由 ee 实现（独立 worktree `herdr-along-hflow-switch`），已核对。证据：该 worktree 的 `.scratch/hflow-switch/evidence/ee-attempt1.md`。

- `off` 同时隐藏 `hflow` 与 `hflow-progress`；`on` 只设 `hflow.hidden = false`，不覆盖进度块。
- description 改为 `Requires herdr-flow 0.20.0 or later; install it first. Off by default.`
- 核对：`node --experimental-vm-modules --test tests/*.test.mjs` → 35 pass（含新增 19）。
- 已验证（真机 2026-12-14）：stack 的 active 子被隐藏后回落到 Files。
