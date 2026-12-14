# ee · herdr-along 票 01 + 02

仓库：`/Users/chenweilong/project/herdr-along`（所有命令都在这里跑）。先读这四份，再动手：

- `.scratch/hflow-switch/spec.md`
- `.scratch/hflow-switch/issues/01-switch-hides-both.md`
- `.scratch/hflow-switch/issues/02-first-run-guide.md`
- `docs/adr/0001-hflow-switch-gates-display.md`

## 票 01：关闭时两块一起停

- 布局的 `hflow` 开关，`off` 分支同时隐藏侧栏块 `hflow` 与右栏进度块 `hflow-progress`；`on` 分支保持现状（不设置这两个字段）。
- 开关的 `description` 改成前置条件：需要 herdr-flow 0.20.0，先安装；默认仍为 `false`。
- 新增一条布局断言用例（读 JSON，不依赖 herdr）：off 分支同时含两个 id、`default` 为 `false`、description 含前置条件。

## 票 02：未就绪引导端到端

- 判定抽成纯模块（放在 `along/mods/along-chrome/` 下，由 `main.js` import），输入：开关值、探测结果、已引导标志；输出：是否启用、是否显示引导。
- 探测两个事实：`hflow --version` 成功 **且** `appHome()/mods/` 下 `hflow-status`、`hflow-progress` 两个目录都在。只探版本会漏掉「CLI 有、mod 没拷」。
- `checking()` 为真时跳过探测（`herdr-app check` 会真跑 exec）。探测结果缓存在实例上，不新增定时器。
- 触发是**状态**不是边沿：开关 `true` + 未就绪 + 已引导标志未置。标志存 `shared()`，就绪后清除（移除后能再次引导）。
- 引导复用品牌行已有的弹窗机制：`along-chrome` 打开 `along-menu`，`along-menu` 增加一种「复制一段文本」的动作项（现在只有路径复制与 `run` 两种）。
- 命令来源：`~/.config/herdr-app/hflow.json` 的 `installCommand`。文件不存在或字段为空 → 只显示「未安装」，**不出现任何地址**。
- 用户可见文案一律英文；每个控件带 `role("button")` 与 `accessibility_label`。
- 该 mod 的 d.ts 里补 `layoutOptions` 声明（当前没有）。
- node 用例覆盖：三态 × 就绪/未就绪 × 已引导/未引导。

## 硬约束

- **不要 commit、不要 push、不要 stash**。
- 工作区里有别人正在改的文件，**不要动、不要 stash、不要算进你的 diff**：`along/mods/along-pane/main.js`、`along/mods/along-pane/float.js`、`along/mods/along-pane/back.svg`、`tests/float.test.mjs`。
- 不要动 `along-panels/`、`GLOSSARY.md`、`docs/`、`.scratch/` 里别的票文件。
- 不要真的安装或执行 herdr-flow；本票只做探测与引导。
- 改完跑并贴原文输出：`node --test tests`（注意里面有别人的 `float.test.mjs`，只要求你新增的用例通过，全量结果照实报）。

## 证据

写 `.scratch/hflow-switch/evidence/ee-attempt1.md`，包含：改了哪些文件与为什么、判定模块的输入输出契约、探测与引导的触发条件、测试原文输出。

全部完成后**单独一行**输出 `DONE ee`。卡住就单独一行输出 `BLOCKED ee: <原因>`，并说明卡在哪一步、需要什么。
