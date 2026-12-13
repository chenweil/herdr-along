---
id: "01"
blocked-by: []
---

# 01: 关闭时两块一起停

**What to build:** 开关关掉时侧栏板与右栏进度图一起消失，右栏不卡在进度图上；开关说明写上前置条件（需要 herdr-flow 0.20.0，先安装）。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] off 分支同时隐藏侧栏块与进度块
- [ ] 关掉后右栏回到文件面板（若实测不回落，去掉进度块那一条并记录原因）
- [ ] 开关默认仍为 `false`
- [ ] 布局断言用例覆盖以上三条
