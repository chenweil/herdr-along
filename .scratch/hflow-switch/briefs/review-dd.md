# 代码审查：herdr-along（两轴，只读）

你是评审者，不是作者。**只读**：不改任何源码、不 commit、不 stash。

- 仓库：`/Users/chenweilong/project/herdr-along-hflow-switch`（独立 worktree，分支 `feat/hflow-switch`）
- 固定点：`main`（`2ec21ee`）；HEAD：`86373b9`
- diff：`git diff main...HEAD`；提交：`git log main..HEAD --oneline`
- Spec：`.scratch/hflow-switch/spec.md`，以及 `issues/01-switch-hides-both.md`、`issues/02-first-run-guide.md` 的验收项
- ADR：`docs/adr/0001-hflow-switch-gates-display.md`（本文档的决策边界，审查时当作标准之一）

**不要碰**主工作树 `/Users/chenweilong/project/herdr-along`。

## 轴一：Standards

仓库没有 `CODING_STANDARDS.md` 或 `CONTRIBUTING.md`；标准来自仓库自身的明文约定（读 `README.md`、`along/RECIPE.md`、`GLOSSARY.md` 与已有代码风格），外加下面的 smell baseline。

本仓已声明的约定（找到一条违反就点名引用）：

- 用户可见文案一律英文；中文只出现在注释里。
- 图标控件必须带 `role("button")` 与 `accessibility_label`。
- 测试只测外部行为；源码正则断言只用于视觉细节。
- mod 不跨目录 import；`place: "none"`，位置只由布局决定。

**Smell baseline（Fowler, Refactoring ch.3）**——仓库有明文标准时以仓库为准；这些永远是判断项，不是硬违规：

- **Mysterious Name**：名字不说明它做什么/持有什么 → 改名；改不出诚实的名字说明设计混浊。
- **Duplicated Code**：同一逻辑形状在多个 hunk/文件重复 → 提取共享形状。
- **Feature Envy**：方法过度访问别的对象的数据 → 把方法移到它羡慕的数据上。
- **Data Clumps**：同几个字段/参数总一起出现 → 合成一个类型。
- **Primitive Obsession**：用原始类型/字符串顶替领域概念 → 给概念一个小类型。
- **Repeated Switches**：同一类型上的 switch/if 级联反复出现 → 多态或共享映射。
- **Shotgun Surgery**：一个逻辑改动逼你在很多文件里散着改 → 把一起变的东西聚到一个模块。
- **Divergent Change**：一个文件为多个不相关原因被改 → 拆开。
- **Speculative Generality**：为 spec 没有的需求加抽象/参数/钩子 → 删掉。
- **Message Chains**：长 a.b().c().d() 导航 → 藏到第一个对象的方法后面。
- **Middle Man**：只做转发的类/函数 → 直接调真目标。
- **Refused Bequest**：子类忽略/覆盖大部分继承 → 改组合。

要求：逐文件/逐 hunk 报告（a）违反明文标准处，引用标准来源；（b）baseline smell，点名并引用 hunk。区分硬违规与判断项；工具已经能查的跳过。**400 字以内**。

## 轴二：Spec

对照 spec 与两张票的验收项，报告：

- （a）spec 要求但缺失或只做了一半的；
- （b）diff 里 spec 没要求的行为（scope creep）；
- （c）看起来实现了但实现方式有问题的（例如在 `render()` 里做副作用、边沿触发写成状态驱动、`checking()` 未拦住）。

每条引用 spec 原文一行。**400 字以内**。

## 输出

把两轴写进 `.scratch/hflow-switch/evidence/review-dd.md`，用 `## Standards` 和 `## Spec` 两个小节分开，**不要合并或重新排序**。

完成后**单独一行**输出 `DONE review-dd`；卡住输出 `BLOCKED review-dd: <原因>`。
