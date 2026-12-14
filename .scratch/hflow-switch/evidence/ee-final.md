# ee-final 证据（review 修复 + 票 03 · 0.4.26 发布）

工作树：`/Users/chenweilong/project/herdr-along-hflow-switch`（分支 `feat/hflow-switch`，未 commit / push，未碰主工作树 `/Users/chenweilong/project/herdr-along`、`along-pane/*`、`tests/float*.mjs` 与 `along-panels/VERSION`）。

## 第一部分：review 修复

1. **未就绪低频复检（60s，就绪即停）**
   - `along/mods/along-chrome/hflow-guide.js`：新增 `HFLOW_RECHECK_MS = 60_000` 与纯函数 `shouldScheduleRecheck({ switchValue, ready })`，并按主控实测更新引导文案为安装后自动出现。
   - `along/mods/along-chrome/main.js`：新增 `scheduleRecheck(cx)` / `stopRecheck()` / `close()`。仅在开关显式为 `true` 且探测未就绪时排一次 60s `cx.timer.after` 复检（窗口隐藏时延迟到下一轮）；一旦探测就绪即 `stopRecheck()` 并清除 `shared("along.hflow.guided")`，开关关闭或视图关闭时取消任务，不留常驻定时器。
   - `.scratch/hflow-switch/spec.md`：同步将“不新增定时器”更新为“探测只在开关值变化与首次渲染时触发；未就绪时每 60s 复检一次，就绪后停止。”
2. **死状态清理**
   - `along/mods/along-chrome/main.js`：移除只写不读的 `this.ready`、`this.probing` 与与 `shared()` 重复的 `this.guideOpened`；仅保留 `lastSwitch`、`probeSeq`、`recheckTask`，已引导状态单一事实源留在 `shared("along.hflow.guided")`。
3. **弹窗行对齐**
   - `along/mods/along-menu/main.js`：无 `icon` 的动作行（如 `Dismiss`）渲染 `div().size(14).flex_none()` 占位，与带 14px 图标的行保持文字左缘对齐。
4. **`evaluateHflowGuide` 的 `enabled` 真正被消费**
   - `along/mods/along-chrome/main.js`（`syncHflowGuide`、`scheduleRecheck`、`probeHflow`）与 `shouldScheduleRecheck` 均显式检查 `decision.enabled`（未启用时不探测、停复检）。
5. **`render()` 副作用说明**
   - 保留现状，在 `along/mods/along-chrome/main.js` 的 `render(cx)` 与 `syncHflowGuide` 处加注释说明为何在 render 中触发（`layoutOptions()` 无独立变更回调，spec 明确在首次渲染与开关变化时探测）以及两道闸门（`checking()` 跳过检查期、`lastSwitch` 边沿比较挡住常规重绘）。
6. **不成立项未动**
   - 未修改 `along/layouts/along.json` 的 `on` 分支（herdr-app 0.1.21 实测 off 回 Files、on 进度图正常回来）。

## 第二部分：票 03（0.4.26 发布）

- `along/VERSION`：`0.4.25` -> `0.4.26`（`along-panels/VERSION` 保持 `0.4.25` 未动）。
- `along/CHANGELOG.md`：顶部新增 `## 0.4.26 - 2026-12-15` 条目（off 双隐藏、探测与引导、60s 未就绪复检、`along-menu` copy 项与对齐）。
- `along/RECIPE.md`：同步版本 `0.4.26`、`hflow` 开关语义（off 双隐藏、on 不覆盖、最低版本 `herdr-flow` 0.20.0+）、`along-chrome` 探测与引导流程（`~/.config/herdr-app/hflow.json` 的 `installCommand`）、`along-menu` 的 copy 项 / `title`+`message` 头部 / 14px 占位对齐，以及 Data / Commands and programs 列表。
- `README.md`：版本表 `along/` 更新为 `0.4.26`；`What it runs` 补上 `hflow --version` 与 `appHome()/mods/` 目录检查、读取 `~/.config/herdr-app/hflow.json`，并明确 Along 不会执行安装。
- `tests/hflow-guide.test.mjs`：新增 `shouldScheduleRecheck` 单测（断言 60_000ms 与仅 `switch=true && ready=false` 时排复检）。

## 验收输出

### 1. `node --experimental-vm-modules --test tests/*.test.mjs`

```text
1..36
# tests 36
# suites 0
# pass 36
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 64.86775
```

### 2. `herdr-app check` 与版本号核对

```text
check passed: along/mods/along-chrome
check passed: along/mods/along-menu
along/VERSION=0.4.26
along-panels/VERSION=0.4.25
```

### 3. `git status --short`

```text
 M .scratch/hflow-switch/evidence/ee-attempt1.md
 M .scratch/hflow-switch/spec.md
 M README.md
 M along/CHANGELOG.md
 M along/RECIPE.md
 M along/VERSION
 M along/mods/along-chrome/hflow-guide.js
 M along/mods/along-chrome/main.js
 M along/mods/along-menu/main.js
 M tests/hflow-guide.test.mjs
?? .scratch/hflow-switch/briefs/
?? .scratch/hflow-switch/evidence/cc-watch-1.md
?? .scratch/hflow-switch/evidence/ee-final.md
?? .scratch/hflow-switch/evidence/review-dd.md
```
