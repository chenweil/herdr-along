# Loomr 借鉴评估 · 2026-12-18

**Along 可以直接 pass 整套集成。herdr-flow 值得借两项合并保护，再补一个展示缺口。** 如果只做一件事，先让 `workflow merge` 保住未提交的工作。若只考虑当前 Along worktree，读完这份评估就可以结束调研。

对照 [12 月 15 日讨论稿](spec.md)，我会把独立的 `hflow brief` 从首位移走。Loomr 后续加入了自动交付前的校验，见 [12 月 17 日的自动交付改动](https://github.com/victorGPT/loomr/commit/3e7123dae6a12d6525f1e9db33552f7734a9f4ee) 和 [当前验证逻辑](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/cli/reconciler.js#L312-L340)。我们可以在现有的人工合并入口使用同样的检查，保留人工决策。

## 先解决两个会影响交付内容的问题

### 1. 合并和回收分开判断，保住票 worktree 的未提交文件

在 hflow 的临时 Git 仓库中，让 01 通过评审，再改一个已跟踪文件 `shared.txt`，新增未跟踪的 `temp.txt`。主仓干净，票目录的 `_worktree_dirty()` 返回真。三组结果如下。

| 路径 | 合并命令退出码 | 票目录与未提交内容 |
| --- | --- | --- |
| 有提交，默认合并 | 0 | 目录被移除，两处改动均未进入主仓 |
| 分支已在主仓历史中，无 merge 记录，走补记 | 0 | `backfilled=true`，目录也被移除 |
| 有提交，加 `--keep-worktree` | 0 | 目录和未提交内容都保留 |

原因在 `scripts/hflow_workflow.py`。第 2956 行检查主 cwd，第 3037、3175 行在补记和普通成功后都以 `force=True` 回收票目录。这符合当前 `docs/spec/workflow-merge.md` 的约定。保留分支只能保住已经提交的内容。

可借 [Loomr 的合并预检](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/scripts/harness.sh#L231-L235) 和 [回收前检查](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/cli/retire.js#L11-L51)。建议在 hflow 两条路径都复用现有 `_worktree_dirty()`。发现脏目录或检查失败就保留目录并明确提示。回收时去掉强制删除，避免检查之后新写的文件被清掉。合并已经成功时分别报告合并结果和回收结果，复用 `worktree_warning`。显式保留目录的行为不变。

**验收**应覆盖上表三行、干净目录正常回收、检查后又有写入、已合并重跑不重复写事件。改动前可先用 `--keep-worktree` 降低风险，它不会把遗漏的文件合进去。

### 2. 记录评审对应的提交，合并前核对

配置 `reviewers = ["spec=pi"]`，在票分支提交 A，让 `review-dispatch` 导出只读快照。检查快照含 A，写入模拟通过报告并运行 `review-await`。之后再提交 B，新增 `late.txt`，执行 `workflow merge --keep-worktree`。

| 加入 B 前的状态 | 本地结果 |
| --- | --- |
| REVIEW 已通过，无活跃 worker | 退出 0，合并提交的第二父提交为 B，含 `late.txt` |
| 再经人工 confirm 进入 DONE | 退出 0，第二父提交同样为 B，含 `late.txt` |

`scripts/hflow_task.py:2126–2198,2928–2929` 用当时的分支提交导出快照和 diff。journal 记录快照路径。之后 `scripts/hflow_workflow.py:2885–2899,2948–2956,3067–3070` 校验状态和分支存在性，按分支名合入。结果和证据文件的哈希无法说明 B 也经过了评审。可选的 `ship_gate.head_sha` 也没有承担这个职责。

Loomr 的 [verifyCandidate](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/cli/kernel.js) 返回带 `head` 的 proof。[ship](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/cli/reconciler.js#L312-L318) 成功读到不同的 tip 时会重新验证。它仍将交付交给项目命令，不能据此推断所有竞态都已消除。

**建议只从快照评审路径开始。** 导出时记录实际用的完整 SHA，关联当前 attempt 的通过结论。真正合入新内容时核对 SHA，读取失败或不一致就保留现场并要求复核，合并使用已核对的 SHA。旧记录缺字段要明确显示未绑定。另行定义重新评审的入口，尤其是 DONE 后的修订，不能偷偷撤销人的确认。历史合并的幂等和补记要单独处理。

这里有一个会影响迁移的差别。hflow 的 `docs/workflow-guide.md:65–79` 演示普通单 reviewer 在工作目录审查，人在 confirm 后才提交。若对所有流程一律要求审前提交，会拒绝这个合法流程。单 reviewer 可另议按内容比对，或先调整提交时机。无需顺便引入自动提交、自动批准或自动合并。

## 复核原稿的三票场景

用临时票池先开 01、03，01 人工确认后改票面，02 依赖 01，03 通过 review 等 confirm。没有运行中的 worker。把同一份 `workflow status --no-resources` 数据交给现有两个 mod 的纯函数，得到以下结果。

| 票 | hflow 的事实 | 进度图在 280px 和 368px 的文字 | 应展示的含义 |
| --- | --- | --- | --- |
| 01 | DONE，stale，merged=false | DONE · 需人 | 核对票面，尚未合并 |
| 02 | blocked，依赖 01 | BLOCKED · 等 1 | 等依赖，不单列为人工待办 |
| 03 | REVIEW，healthy，allowed_next 只有 confirm | REVIEW · 已绑定 | 等人确认 |

左板显示「轮到人：修票面 01」。右板的 `preview.needsHuman` 只有 01，`attention` 为空。03 在图中可见，缺了该由谁处理的信息。这个样例没有运行 tick，`inbox list` 只有 pin_drift，ack 后为空，前后 status 完全一致。

| 票池 | status 文本 | 缩进 JSON |
| --- | ---: | ---: |
| 3 票 | 944 B | 3,635 B |
| 100 票 | 5,895 B | 81,045 B |

后者额外加入 97 张依赖 01 的长中文标题票，按 UTF-8 含换行计，路径长度会影响数字。3 票文本本身已小于 Loomr 的 3,072 字节预算，却没有打印 03 的 `allowed_next`。大票池值得裁剪，当前最先要补的是遗漏的动作。

**建议把原稿 02 缩小，和 01 共用一份数据。** 借 [Loomr 按待答问题分组的做法](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/mods/spec01-panel/panel.js#L476-L496)，由 hflow 在生成 status 时复用现有动作判断，逐票给出当前需要人的原因，保持主动作的排序不变。首版给 03 标「等确认」，折叠时仍能发现，CLI 文本同步展示。无需独立 Inbox、额外轮询或新命令。票多时再考虑给 status 加精简输出，参考 [brief 的计数、截断和下钻入口](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/cli/feed.js#L442-L464)。

## 三个项目各自负责什么

| 项目与入口 | 调用方向和边界 |
| --- | --- |
| [Along 布局](../../along/layouts/along.json) 与 [along-spaces](../../along/mods/along-spaces/main.js#L109-L110) | 布局开关控制两个 hflow mod 的展示。`Needs you` 汇集 blocked/error 的终端，点击可回到现场。没有活跃终端的票留给 hflow 展示，保持 [ADR 0001](../../docs/adr/0001-hflow-switch-gates-display.md) 的安装边界。 |
| herdr-flow CLI 与 mod | `hflow-status` → `workflow status --json --no-resources` → `_status_rows / _next_action` → 共享 `hflow.board` → `hflow-progress.projectProgress`。只读展示沿用 ADR 0002、0003。评审与合并分别由 `hflow_task.py` 和 `hflow_workflow.py` 负责。 |
| Loomr | [feed](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/cli/feed.js) 从事件派生线程状态。自动交付走 reconciler → kernel → 项目 check → proof → deliver，可另配 probe。这个循环与 hflow 的人工确认、显式合并边界不同。 |

## 其余做法何时值得再看

- **失败经验随重试传递**。Loomr [给下次派工带上最近五条失败尝试](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/tests/dead-end.test.js#L67)。hflow 0.21 的 `brief_skeleton` 和 `task judge` 已提供上次结果和证据路径。出现多轮反复尝试同一解法时，再把「试过什么、失败原因、证据」提取到派工说明。先不建全局经验库。
- **改动范围和测试弱化检查**。可借鉴从基线读取规则、把越界文件列给 reviewer。hflow 的文件范围目前写在自由文本 brief，直接照搬没有 OWNS 就拒绝的规则会挡住旧票。实测给 Loomr `checkGoodhart` 一段 Python diff，新增 `@unittest.skip` 并把 `self.assertEqual` 改成 `pass`，返回 `ok: true`，前后断言都计为零。不能拿它为 hflow 的 Python 测试兜底。
- **Leader guard、自动调度、多模型竞速、Web 工作台**。没有看到本次项目需要替换现有派工、人工闸门或终端交互的证据。尤其 [guard](https://github.com/victorGPT/loomr/blob/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54/cli/guard.js) 涉及各客户端的工具和会话生命周期，维持原稿的暂缓结论。

## 核验范围

基线为 Along 0.4.27 `d2f1644`、herdr-flow 0.21.0 `ca5d701` 和 [Loomr main `7cd3327`](https://github.com/victorGPT/loomr/tree/7cd3327a1bcd93b8e7a434201ec3587afbf2ef54)。hflow 本地另有未提交的目录发现和远端识别调整，面板函数按工作区读取，合并与任务脚本无本地修改。

- hflow 使用 `tests/test_workflow_merge.py` 的 `MergeTestBase` 和 FakeApi，在临时仓库执行真实 Git、journal 和 CLI 命令处理函数。评审报告为模拟输入。面板调用 `actionView` 与 `projectProgress`，没有启动 Herdr 或真实 agent。
- Loomr 在 `kernel / dead-end / harness / reconciler / feed-cli` 中选跑 11 个相关测试，11 通过。Along 的 `hflow-layout` 与 `hflow-guide` 共 20 个测试通过。未跑三仓全量回归或真机 E2E。
