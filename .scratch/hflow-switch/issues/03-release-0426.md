---
id: "03"
blocked-by: ["01", "02"]
---

# 03: 0.4.26 发布

**What to build:** 版本与文档对齐，声明对 herdr-flow 0.20.0 的依赖；`along-panels` 不动、不跟版本。

**Blocked by:** 01, 02，以及另一仓的 herdr-flow 0.20.0

**Status:** ready-for-agent

- [x] VERSION 0.4.26，CHANGELOG 记录本轮
- [x] README 的「What it runs」补上探测会执行什么
- [x] RECIPE 写明开关语义与前置条件
- [x] `along-panels` 的 VERSION 保持不动

## Comments

2026-12-15 由 ee 完成，主控复核并合并。

- `along/VERSION` 0.4.26，`along-panels/VERSION` 保持 0.4.25。
- CHANGELOG / RECIPE / README 同步：off 双隐藏、on 不覆盖、引导与 60s 未就绪复检、`along-menu` 的 copy 项与 14px 对齐、最低版本 0.20.0。
- review 修复：未就绪时 60s 复检（就绪即停）；删除只写不读的状态，guided 单一事实源；无图标行保留占位对齐；`enabled` 真正被消费；render 副作用加注释说明。
- 复核：`node --experimental-vm-modules --test tests/*.test.mjs` → 36 通过；`herdr-app check` 两个 mod 通过；已合并进 `main`（675dcfc）。
- 真机：装 0.20.0 后把新 along-chrome/along-menu 同步进 `~/.config/herdr-app/mods/`，`check` 通过，侧栏板正常。
