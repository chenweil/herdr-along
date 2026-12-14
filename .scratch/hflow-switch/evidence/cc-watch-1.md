# cc-watch-1 — 只读看门狗巡检

执行时间：2026-12-15 01:1x（Asia/Shanghai）
性质：只读，未改动任何被测仓库。

## 1. herdr-flow：Python 单测

命令：`cd /Users/chenweilong/project/herdr-flow && python3 -m unittest discover -s tests`

```
Ran 737 tests in 69.332s
OK
```

结论：737 通过，0 失败。

## 2. herdr-flow：Node 单测（mods）

命令：`cd /Users/chenweilong/project/herdr-flow && node --test mods/hflow-status/test mods/hflow-progress/test`

```
1..127
# tests 127
# pass 127
# fail 0
# cancelled 0
# skipped 0
# todo 0
```

结论：127 用例全通过。

注：hflow-progress 侧覆盖了近期两条缺陷（active space 越界不整板失败、只有失败 active space 时不误写"没有实例"），对应用例均通过。

## 3. herdr-along-hflow-switch：Node 单测

命令：`cd /Users/chenweilong/project/herdr-along-hflow-switch && node --experimental-vm-modules --test tests/*.test.mjs`

```
1..35
# tests 35
# pass 35
# fail 0
# cancelled 0
# skipped 0
# todo 0
```

结论：35 用例全通过。

## 4. 主工作树未提交改动检查

`cd /Users/chenweilong/project/herdr-along && git status --porcelain` → 输出为空（0 条），工作区干净，无未跟踪文件、无暂存改动。

补充状态：

- 分支：`main`，相对 `origin/main` **ahead 1**
- 本地领先提交：`464ef33 docs(hflow): 发版目标改到 0.4.26，补实测结论`
- stash：无
- worktree 列表：
  - `/Users/chenweilong/project/herdr-along` → `464ef33 [main]`
  - `/Users/chenweilong/project/herdr-along-hflow-switch` → `86373b9 [feat/hflow-switch]`

即：主工作树有 1 个未推送提交需要留意，但没有任何未提交改动。

## 汇总

| 检查项 | 结果 |
| --- | --- |
| herdr-flow python unittest | Ran 737 / OK |
| herdr-flow node mods | tests 127 / pass 127 / fail 0 |
| hflow-switch node | tests 35 / pass 35 / fail 0 |
| herdr-along 未提交改动 | 无（但 ahead origin/main 1 个提交） |
