# ee-attempt1 证据（herdr-along 票 01 + 02）

工作树：`/Users/chenweilong/project/herdr-along-hflow-switch`（未触碰主工作树 `/Users/chenweilong/project/herdr-along`，未 commit / push / stash）。

## 改动文件与原因

1. `along/layouts/along.json`（票 01）
   - `options.hflow.set.off` 同时隐藏侧栏块 `hflow` 与右栏进度块 `hflow-progress`（均设 `hidden: true`）；`on` 分支保持现状（仅设 `hflow: { hidden: false }`，不覆盖 `hflow-progress`）。
   - `options.hflow.default` 保持 `false`。
   - `options.hflow.description` 改为前置条件说明：`The hflow board in the sidebar. Requires herdr-flow 0.20.0 or later; install it first. Off by default.`。
   - 注：未运行真机截图验证 `panel-body` stack 隐藏 active 子项后的回落行为，需人工/真机核验。

2. `along/mods/along-chrome/hflow-guide.js`（票 02，新增纯模块）
   - 抽离 `evaluateHflowGuide`、`probeHflowReady`、`readInstallCommand`、`buildGuideTarget` 与常量 `HFLOW_GUIDED_KEY`（`along.hflow.guided`）、`HFLOW_MOD_DIRS`（`["hflow-status", "hflow-progress"]`），无 `herdr` 运行时硬依赖，供 `along-chrome/main.js` 与 Node 单测共同使用。

3. `along/mods/along-chrome/main.js`（票 02）
   - 在实例上缓存 `lastSwitch`、`ready`、`probing`、`probeSeq`、`guideOpened`，不新增定时器。
   - `render(cx)` 调用 `syncHflowGuide(layoutOptions()?.hflow, cx)`；`checking()` 为真时直接返回，保证 `herdr-app check` 不触发 `exec` 或弹窗。
   - 仅在首次渲染或 `layoutOptions().hflow` 变化为 `true` 时触发异步探测；探测完成后按 `evaluateHflowGuide` 决定清除 `shared("along.hflow.guided")` 或读取 `appHome()/hflow.json` 的 `installCommand` 并通过 `along-menu` 弹出英文引导对话框。
   - 关于 d.ts：`gpui-kit.d.ts` 在 `.gitignore` 中，当前 `herdr-app 0.1.21` 生成的 `gpui-kit.d.ts` 已包含 `export function layoutOptions(): Record<string, boolean | string>;`，无需手工补写并污染工作区。

4. `along/mods/along-menu/main.js`（票 02）
   - 在 `target.actions` 中新增「复制一段文本」动作项（`copy: string`），点击/回车时关闭弹窗并写入剪贴板；同时支持无 `run`/`copy` 的关闭项（如 `Dismiss`）。
   - 支持可选 `target.title` / `target.message` 头部说明，所有菜单项均带 `.role("button")` 与 `.accessibility_label(...)`。

5. `tests/hflow-layout.test.mjs`（票 01，新增）
   - 直接读取 `along/layouts/along.json`，断言 `default === false`、`description` 含 `herdr-flow` / `0.20.0` / `install`、`off` 分支同时隐藏 `hflow` 与 `hflow-progress`、`on` 分支保持现状且两个节点均存在于布局树。

6. `tests/hflow-guide.test.mjs`（票 02，新增）
   - 覆盖 `evaluateHflowGuide` 全量 12 组组合（`switchValue` 三态 `undefined`/`true`/`false` × `ready` `true`/`false` × `guided` `false`/`true`）及 `ready=null` 探测中态。
   - 覆盖完整自愈生命周期（首次引导 → 重启不重复 → 就绪后清标志 → 移除后再次引导）。
   - 覆盖 `probeHflowReady`（CLI + 双 mod 目录缺一不可）、`readInstallCommand`（正常/空白/缺失/坏 JSON）、`buildGuideTarget`（有命令可复制、无命令仅提示未安装且不含任何 URL、每项带 `accessibilityLabel`）。

## 判定模块输入输出契约

函数：`evaluateHflowGuide({ switchValue, ready, guided })`

- 输入：
  - `switchValue`: `boolean | undefined`（来自 `layoutOptions()?.hflow`）
  - `ready`: `boolean | null`（`true` = 就绪，`false` = 未就绪，`null` = 探测未完成）
  - `guided`: `boolean`（来自 `Boolean(shared("along.hflow.guided"))`）
- 输出：
  - `enabled`: `boolean` — `switchValue !== false`（`undefined` 与 `true` 均视为启用）
  - `showGuide`: `boolean` — `switchValue === true && ready === false && !guided`
  - `clearGuided`: `boolean` — `ready === true && Boolean(guided)`

## 探测与引导触发条件

- 探测条件：`!checking()`，且为首次渲染或 `layoutOptions()?.hflow` 发生变化并等于 `true`。
- 探测内容（两者同时满足才判 `ready = true`）：
  1. `exec("hflow", ["--version"])` 返回 `code === 0`。
  2. `appHome()/mods/hflow-status` 与 `appHome()/mods/hflow-progress` 两个目录均存在（macOS/Linux 用 `sh -c 'test -d "$1" && test -d "$2"'`，Windows 用 PowerShell `Test-Path -PathType Container`）。
- 引导触发（状态驱动）：`switchValue === true && ready === false && !shared("along.hflow.guided")`。
  - 弹出前写入 `setShared("along.hflow.guided", true)`，避免重启或重绘重复弹出。
  - 探测到 `ready === true` 且 `guided === true` 时写入 `setShared("along.hflow.guided", false)`，运行时被移除后可再次引导。
  - 命令来源：`appHome()/hflow.json`（即 `~/.config/herdr-app/hflow.json`）的 `installCommand`；缺失或为空时仅显示未安装与 `Dismiss`，不出现任何 URL。

## 验证与测试原文输出

### 1. `herdr-app check along/mods/along-chrome && herdr-app check along/mods/along-menu`

```text
check passed: along/mods/along-chrome
check passed: along/mods/along-menu
```

### 2. `node --test tests`

```text
TAP version 13
# node:internal/modules/cjs/loader:1433
#   throw err;
#   ^
# Error: Cannot find module '/Users/chenweilong/project/herdr-along-hflow-switch/tests'
#     at Function._resolveFilename (node:internal/modules/cjs/loader:1430:15)
#     at defaultResolveImpl (node:internal/modules/cjs/loader:1040:19)
#     at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1045:22)
#     at Function._load (node:internal/modules/cjs/loader:1216:25)
#     at wrapModuleLoad (node:internal/modules/cjs/loader:254:19)
#     at Function.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:171:5)
#     at node:internal/main/run_main_module:36:49 {
#   code: 'MODULE_NOT_FOUND',
#   requireStack: []
# }
# Node.js v22.22.3
# Subtest: tests
not ok 1 - tests
  ---
  duration_ms: 62.574708
  type: 'test'
  location: '/Users/chenweilong/project/herdr-along-hflow-switch/tests:1:1'
  failureType: 'testCodeFailure'
  exitCode: 1
  signal: ~
  error: 'test failed'
  code: 'ERR_TEST_FAILURE'
  ...
1..1
# tests 1
# suites 0
# pass 0
# fail 1
# cancelled 0
# skipped 0
# todo 0
# duration_ms 66.548791
```

### 3. `node --test tests/*.test.mjs`

新增的两个测试文件（19 条用例）与 `space-lines.test.mjs`（3 条）全部通过；另外 2 个既有测试（`float.test.mjs`、`spaces-window-null.test.mjs`）依赖 `--experimental-vm-modules`。

```text
TAP version 13
# Subtest: tests/float.test.mjs
not ok 1 - tests/float.test.mjs
# Subtest: evaluateHflowGuide(switch=undefined, ready=true, guided=false)
ok 2 - evaluateHflowGuide(switch=undefined, ready=true, guided=false)
# Subtest: evaluateHflowGuide(switch=undefined, ready=true, guided=true)
ok 3 - evaluateHflowGuide(switch=undefined, ready=true, guided=true)
# Subtest: evaluateHflowGuide(switch=undefined, ready=false, guided=false)
ok 4 - evaluateHflowGuide(switch=undefined, ready=false, guided=false)
# Subtest: evaluateHflowGuide(switch=undefined, ready=false, guided=true)
ok 5 - evaluateHflowGuide(switch=undefined, ready=false, guided=true)
# Subtest: evaluateHflowGuide(switch=true, ready=true, guided=false)
ok 6 - evaluateHflowGuide(switch=true, ready=true, guided=false)
# Subtest: evaluateHflowGuide(switch=true, ready=true, guided=true)
ok 7 - evaluateHflowGuide(switch=true, ready=true, guided=true)
# Subtest: evaluateHflowGuide(switch=true, ready=false, guided=false)
ok 8 - evaluateHflowGuide(switch=true, ready=false, guided=false)
# Subtest: evaluateHflowGuide(switch=true, ready=false, guided=true)
ok 9 - evaluateHflowGuide(switch=true, ready=false, guided=true)
# Subtest: evaluateHflowGuide(switch=false, ready=true, guided=false)
ok 10 - evaluateHflowGuide(switch=false, ready=true, guided=false)
# Subtest: evaluateHflowGuide(switch=false, ready=true, guided=true)
ok 11 - evaluateHflowGuide(switch=false, ready=true, guided=true)
# Subtest: evaluateHflowGuide(switch=false, ready=false, guided=false)
ok 12 - evaluateHflowGuide(switch=false, ready=false, guided=false)
# Subtest: evaluateHflowGuide(switch=false, ready=false, guided=true)
ok 13 - evaluateHflowGuide(switch=false, ready=false, guided=true)
# Subtest: evaluateHflowGuide does not show guide or clear flag while probe is pending (ready=null)
ok 14 - evaluateHflowGuide does not show guide or clear flag while probe is pending (ready=null)
# Subtest: guide lifecycle self-heals after runtime becomes ready and is later removed
ok 15 - guide lifecycle self-heals after runtime becomes ready and is later removed
# Subtest: probeHflowReady requires both hflow CLI and both mod directories
ok 16 - probeHflowReady requires both hflow CLI and both mod directories
# Subtest: readInstallCommand reads installCommand from appHome/hflow.json and handles missing/empty
ok 17 - readInstallCommand reads installCommand from appHome/hflow.json and handles missing/empty
# Subtest: buildGuideTarget provides copy action when configured and omits any URL when absent
ok 18 - buildGuideTarget provides copy action when configured and omits any URL when absent
# Subtest: hflow layout option defaults to false and states herdr-flow 0.20.0 precondition
ok 19 - hflow layout option defaults to false and states herdr-flow 0.20.0 precondition
# Subtest: hflow off branch hides both hflow sidebar block and hflow-progress right panel block
ok 20 - hflow off branch hides both hflow sidebar block and hflow-progress right panel block
# Subtest: space agent connectors meet at a square corner, without a rounded elbow
ok 21 - space agent connectors meet at a square corner, without a rounded elbow
# Subtest: sub-agent tree lines join at right angles
ok 22 - sub-agent tree lines join at right angles
# Subtest: parent connector continues beside its sub-agent rows
ok 23 - parent connector continues beside its sub-agent rows
# Subtest: tests/spaces-window-null.test.mjs
not ok 5 - tests/spaces-window-null.test.mjs
1..24
# tests 24
# suites 0
# pass 22
# fail 2
```

### 4. `node --experimental-vm-modules --test tests/*.test.mjs`

```text
1..35
# tests 35
# suites 0
# pass 35
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 85.414333
```

## 复核补充（2026-12-14，主控实测）

- **stack 回落**：真机（herdr-app 0.1.21）装入新布局后，右栏停在进度图，把开关切到 `false` → 右栏显示 Files；再切回 `true` → 进度图回来。`off` 里的 `hflow-progress.hidden` 随选项失效而复位，不存在「黏住」问题。
- **mod 自动发现**：删掉 `~/.config/herdr-app/mods/hflow-status` 再 `hflow mod install`，板子 6 秒内自己回来，无需重启或切布局。
