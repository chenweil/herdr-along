---
id: "02"
blocked-by: []
---

# 02: 未就绪引导端到端

**What to build:** 打开开关但运行时未就绪时，给一次引导：说清缺什么，给一条可复制的安装命令。命令来自本机 `~/.config/herdr-app/hflow.json` 的 `installCommand`；没有该文件就只说未安装，不出现任何地址。已引导状态持久化，运行时就绪后清除，移除后能再次引导。探测 = CLI 可用且两个 mod 目录都在；`herdr-app check` 期间不探测。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 未就绪 + 开关开 → 出现一次引导
- [ ] 有配置文件时能复制到完整命令；没有时只说未安装
- [ ] 重启窗口后不重复弹；运行时就绪后不再弹
- [ ] 运行时被移除后能再次引导
- [ ] 只有 CLI、没有 mod 时也判为未就绪
- [ ] 判定模块带 node 用例，覆盖三态 × 就绪/未就绪 × 已引导/未引导
