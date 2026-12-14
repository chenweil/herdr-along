# herdr-along 收尾：review 修复 + 票 03（0.4.26）

工作树：`/Users/chenweilong/project/herdr-along-hflow-switch`（分支 `feat/hflow-switch`）。先读：

- `.scratch/hflow-switch/evidence/review-dd.md`（另一位评审者的两轴报告）
- `.scratch/hflow-switch/spec.md`、`issues/01`、`issues/02`、`issues/03-release-0426.md`
- `docs/adr/0001-hflow-switch-gates-display.md`

## 第一部分：修 review 里成立的项

1. **会话内移除运行时后不会再次引导**（review 的 (a) 第二条，成立）：现在只在首次渲染与开关变化时探测，开关不动就永不重探，`clearGuided` 永远不发生，违背 story「运行时被移除后能再次引导」。改法：保持“不新增常驻定时器”的精神——**只在未就绪时**起一个低频复检（60 秒一次，就绪后立刻停），探测逻辑复用现有的 `probeHflowReady`。同步改 spec 里“不新增定时器”那一行，写成“未就绪时每 60s 复检一次，就绪后停止”。
2. **死状态清理**：`this.ready`、`this.probing`、`guideOpened` 有只写不读的；`guideOpened` 与持久化的 `shared("along.hflow.guided")` 重复。只留真正被读的状态，其余删掉。
3. **弹窗行对齐**：`along-menu` 现在只有带 icon 的行才留 14px 图标位，`Dismiss` 行会左移 23px。没有 icon 的行也留同样宽的空位，保持同一弹窗内对齐。
4. **`evaluateHflowGuide` 的 `enabled` 若无人消费**：让 `main.js` 真正用它（未启用时不探测），或删掉这个字段。二选一，别留着只给测试断言。
5. **`render()` 里的副作用**：review 标了反模式。保留现状（spec 明确“首次渲染时触发”，且已有 `checking()` 与边沿比较），但在 `main.js` 那段加一句注释说明为什么必须在 render 里做、以及两道闸门是什么。不要为了消除它引入新的架构。

**不成立的一条**：review 说「off 写下的 hidden 在 on 不复位，进度块会黏住」。真机实测（herdr-app 0.1.21）：off 时右栏回 Files，on 时进度图回来。不要为这条改 `along.json` 的 `on` 分支。

## 第二部分：票 03（0.4.26 发布）

- `along/VERSION` → `0.4.26`；`along/CHANGELOG.md` 顶部加一节（off 双隐藏、引导、探测复检、菜单 copy 项）。
- `along/RECIPE.md`：同步开关语义（off 同时收起两块、on 不覆盖）、引导流程（本机 `~/.config/herdr-app/hflow.json` 的 `installCommand`）、`along-menu` 新增的 copy 项与 title/message 头部、最低版本 0.20.0。
- `README.md`「What it runs」补上：探测会执行 `hflow --version` 与读 `mods/` 目录；**不会**执行安装。
- `along-panels/VERSION` 不动。

## 验收

- `node --experimental-vm-modules --test tests/*.test.mjs` 全绿（当前 35 + 你新增的）
- `herdr-app check along/mods/along-chrome`、`along/mods/along-menu` 通过
- `along/VERSION` = 0.4.26，`along-panels/VERSION` 未变

硬约束：不 commit、不 push、不碰主工作树 `/Users/chenweilong/project/herdr-along`；不碰 `along-pane/*` 与 `tests/float*.mjs`（别人的）。

证据写 `.scratch/hflow-switch/evidence/ee-final.md`；完成单独一行 `DONE along-final`，卡住 `BLOCKED along-final: <原因>`。
