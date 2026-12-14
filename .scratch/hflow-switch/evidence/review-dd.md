# review-dd · herdr-along（feat/hflow-switch，86373b9）

只读审查：`main...HEAD`，1 个提交，7 个文件。未改源码、未 commit、未 stash。

## Standards

**硬违规**

1. `README.md`「Versions」：「When a package changes, bump both together and add the entry to the top of its changelog.」本 diff 改了 `along/layouts/along.json` 与 `along-chrome`/`along-menu` 两个 mod，但 `along/VERSION` 仍是 `0.4.25`，`along/CHANGELOG.md` 顶条（0.4.25）写的是 float 生命周期合并，本次改动无条目。
2. `along/RECIPE.md` 自称「the brief: enough to build Along from an empty folder」，其中「The layout declares one `hflow` switch option, off by default, that shows the board; the board's 进度图 button opens and closes the progress panel」与新的 off 分支（连 `hflow-progress` 一起隐藏）和新说明文字矛盾，未同步；`along-menu` 新增的「复制文本项 + title/message 头部」也未写进它的「Built from」。

其余明文约定都满足：可见文案全英文（`hflow-guide.js:74,91`）；新加的行控件带 `role("button")` 与 `accessibility_label`（`along-menu/main.js:84-85`）；mod 不跨目录 import（`./hflow-guide.js`）；`place: "none"` 未动。

**判断项（smell baseline）**

- **Speculative Generality**：`along-chrome/main.js:38,58,64,85` 的 `this.ready`、`this.probing` 只写不读（全文无读点）；`main.js:41,70` 的 `guideOpened` 与持久化的 `shared("along.hflow.guided")` 是同一件事的两份状态，少一份也不改变行为。
- **Duplicated Code**：最低版本 `0.20.0` 硬编码在 `along.json` 说明与 `hflow-guide.js:74,91`（测试还各断言一次），升版要散着改；`tests/hflow-layout.test.mjs:9` 的 `findNode` 与 `along-chrome/main.js:13` 的 `find` 同一形状。
- **Middle Man**：`evaluateHflowGuide` 的 `enabled`（`hflow-guide.js:9`）在 along 侧无人消费，只有测试断言它。
- **视觉一致性**：RECIPE 说菜单行「31px rows with a 14px icon」，`along-menu/main.js:90` 改成有 `icon` 才画，于是 `Dismiss` 行比「Copy install command」行左移 23px，同一弹窗两行不对齐。

## Spec

**（a）spec 要求但缺失或只做了一半**

- issue 01「关掉后右栏回到文件面板（若实测不回落，去掉进度块那一条并记录原因）」没做：`evidence/ee-attempt1.md` 自己写「未运行真机截图验证 `panel-body` stack 隐藏 active 子项后的回落行为」。spec「stack 的 active 子被隐藏后是否回落到第一个可见子……实现时用截图确认」因此悬空，两种收尾（回落/删掉那条）都没落定。
- issue 02「运行时被移除后能再次引导」只在切开关或重启后成立。spec「探测结果缓存在实例上，只在开关值变化与首次渲染时触发，不新增定时器」＋ ADR「the flag clears once the runtime is ready, so a later removal guides again」：会话内开关不动就不再重探，`clearGuided` 永不发生（`main.js:44-52`）。用例只测纯函数，没盖这条接线。

**（b）diff 里 spec 没要求的行为**

- `along-menu` 新增 `target.title` / `target.message` 头部，并顺手改了既有 path 菜单（`copy:true` 改成 `value`、每行加 `role`/`accessibility_label`、默认图标）。spec 只要求「给它加一种「复制一段文本」的项」。无障碍修正本身对，但影响所有既有菜单，超出本票。

**（c）实现了但方式有问题**

- **`render()` 里有副作用**：`main.js:98-99` 在 render 里调 `syncHflowGuide`，链到 `cx.spawn` / `setShared` / `openOverlay`（`main.js:60,74,75`）。被 `checking()` 与边沿比较挡住，不至于每帧重入，但仍是「渲染期做写入」这个反模式。
- **off 写下的 hidden 在 on 不复位**：`along.json` 的 `set.on` 只复位 `hflow`，`hflow-progress.hidden:true` 留在原地；而 `panel-body` 的 `active` 可能正停在 `hflow-progress`。一次 off→on 之后进度块仍是隐藏的，板子的「进度图」按钮（`layout.select` 那个子）打不开右板，违背 story 4「再打开开关时板子立刻回来」；spec「on 分支不设置这些字段，交给布局与保存的点击状态」没覆盖这个后果。需实测确认 `hidden` 是否真会黏住。
