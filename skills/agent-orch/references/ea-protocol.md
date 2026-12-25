# EA 前台与子代理协议

本文件是 `SKILL.md` 的细则参考：角色边界、主会话与子代理的短契约、提示模板、用户决策回路、中断恢复与 wiki 规范。路径均相对技能目录；`<taskDir>` 为 `scripts/orchestrator.mjs init` 返回的 `task_dir`。

## 1. 角色边界

| 角色 | 上下文 | 负责 | 禁止 |
|------|--------|------|------|
| 主会话（EA 前台） | 当前用户会话 | 与用户对话；派发/续派编排子代理与 worker；按 `DISPATCH` 清单并发派单；原样转交短契约；聚合 `NEEDS_DECISION` 一轮问用户并回传；简短汇报 | 读仓库文件或长报告；拆解；写简报；运行 `orchestrator.mjs`；读写台账；验收；汇总；读写 wiki |
| 编排子代理 | 每次全新上下文 | `init`、拆解、写简报与台账、`preflight`、验收、重试裁决、`report`、汇总、wiki 读写 | 再派发任何子代理（含 reviewer/helper）；直接联系用户；向主会话粘贴长报告或台账全文 |
| worker 子代理 | 每次全新上下文、只执行一次 | 读 `briefs/<task-id>.md` 并执行单个任务；产物、验证输出与完整报告落文件；只回短契约 | 再派发子代理；越出 `write_scope` 修改；读写 wiki；直接联系用户 |

调用链：`主会话 → 编排子代理 →（DISPATCH 工单）→ 主会话 → worker →（短契约）→ 主会话 → 编排子代理`。子代理之间不直接互相调用，主会话只做传话与派发，不裁决内容。

## 2. 提示模板

### 2.1 主会话 → 编排子代理（首派，全新上下文）

```text
你是 agent-orch 的编排子代理，使用全新上下文。先读取以下规范再开始：
- <skillDir>/SKILL.md
- <skillDir>/references/ea-protocol.md
- <skillDir>/references/conflict-and-batches.md
- <skillDir>/references/scripts.md

用户请求（原文）：<粘贴用户请求原文>
工作目录：<cwd / 项目根>
任务 slug 建议：<kebab-slug 或“由你拟定”>

按规范完成 init、拆解、简报、台账、preflight、验收、汇总与 wiki。
不得再派发任何子代理；需要执行或集成时返回 kind="DISPATCH" 工单，由主会话派发。
只回短契约（kind=DISPATCH / NEEDS_DECISION / BLOCKED / FINAL），不粘贴计划、台账或报告正文。
```

不粘贴大段历史、旧对话或整份计划；用户请求原文与路径指针足够。

### 2.2 主会话 → 编排子代理（续派/恢复）

```text
你是 agent-orch 的编排子代理，使用全新上下文。先读取技能规范：
<skillDir>/SKILL.md、references/ea-protocol.md、references/conflict-and-batches.md、references/scripts.md。

继续处理任务目录：<taskDir>
先读取任务目录状态（ledger.json、briefs/、reports/、verify/、inputs/）与 wiki/index.md 后恢复。
<若是转交 worker 短契约：粘贴 worker 短契约原文与 session_id>
<若是用户决策答复：粘贴用户答复原文>

不得再派发子代理；只回短契约。
```

宿主支持子代理会话续用时，优先续用同一编排子代理会话并只追加“worker 短契约原文”或“用户答复原文”，无需重复完整规范。

### 2.3 主会话 → worker 子代理（按工单派发）

```text
你是 agent-orch 的 worker 子代理，只执行一次，使用全新上下文。
读取 <taskDir>/briefs/<task-id>.md 并严格按简报执行。
不得再派发子代理；范围外修改停下并在回报中说明。
完整报告写 <taskDir>/reports/<task-id>.md，验证输出写到简报指定位置。
只按简报要求的短契约格式回报，不粘贴长文。
```

### 2.4 主会话 → 编排子代理（转交 worker 结果）

worker 返回后，把短契约原文与 `session_id`（若宿主提供）一起交回编排子代理；主会话不总结、不改写、不评价、不验收。

## 3. 短契约

### 3.1 编排子代理 → 主会话

用 `kind` 区分状态，只带路径与单行摘要：

```json
{ "kind": "DISPATCH", "task_dir": "<taskDir>", "tickets": [ { "id": "T1", "brief": "briefs/T1.md" } ] }
{ "kind": "NEEDS_DECISION", "task_dir": "<taskDir>", "questions": [ { "id": "Q1", "question": "...", "options": ["..."], "impact": "...", "recommendation": "..." } ] }
{ "kind": "BLOCKED", "task_dir": "<taskDir>", "summary": "...", "evidence": "..." }
{ "kind": "FINAL", "task_dir": "<taskDir>", "result": "...", "concerns": "...", "report": "summary.md", "wiki_updated": ["<page>"] }
```

- `DISPATCH.tickets` 只列当前就绪且彼此无冲突的任务；并发位由编排子代理按上限 5 与 `preflight` 计算
- `NEEDS_DECISION.questions` 尽量聚合所有待用户拍板的问题，供主会话一轮问完
- 需要追问上下文而非用户决策时，编排子代理内部处理（`NEEDS_CONTEXT` → 补上下文后换新 worker），不要把上下文问题抛给用户
- 短契约只带路径与单行摘要；完整内容写任务目录文件

### 3.2 worker → 主会话（及转交编排子代理）

```text
<DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | NEEDS_DECISION | BLOCKED>
改动/产物路径：<paths>
单行验证摘要：<一行>
遗留问题：<none 或简述>
完整报告：reports/<task-id>.md
```

`NEEDS_DECISION` 追加：问题 / 选项 / 影响 / 建议。其余状态沿用既有短契约。

### 3.3 ledger 状态映射（由编排子代理写入）

| worker 回报 | ledger `status` | 后续动作 |
|-------------|-----------------|----------|
| `DONE` | `done` | 验收通过后更新台账并重跑 `preflight` |
| `DONE_WITH_CONCERNS` | `done_with_concerns` | 先读 concerns；正确性/范围问题按未通过处理 |
| `NEEDS_CONTEXT` | `needs_context` | 编排子代理补齐上下文后换新 worker 重派 |
| `NEEDS_DECISION` | `needs_decision` | 问题摘要写入 `blocker`，向主会话返回 `NEEDS_DECISION`；得到用户答复后恢复 |
| `BLOCKED` | `blocked` | 区分拆分、补上下文/上报、重新裁决；标阻塞上报 |

## 4. 用户决策回路

1. worker 返回 `NEEDS_DECISION`（或编排子代理拆解时发现需用户拍板）→ 编排子代理用 `ledger upsert-task` 把任务状态置 `needs_decision`，问题摘要写入 `blocker`
2. 编排子代理返回 `kind: "NEEDS_DECISION"`（聚合问题；每个问题带选项、影响、建议）
3. 主会话把问题聚合成**一轮**问用户，等待答复（不替用户做决定）
4. 用户答复后，主会话将答复原文交回编排子代理（续用会话或带 `task_dir` 重派）
5. 编排子代理把决定写入 `<taskDir>/inputs/<task-id>-decision.json` 作为 `ledger upsert-task` 载荷：状态恢复为 `pending` 或 `in_progress`，`blocker` 置 `null`；有长期价值的决定记入 wiki
6. 编排子代理重跑 `preflight`（标准模式）并继续返回 `DISPATCH`；返工一律换新 worker

## 5. 轻量模式与标准模式

| 条件 | 模式 | 编排子代理动作 |
|------|------|----------------|
| 拆解结果只有 1 个任务，无依赖、无并发需要 | 轻量 | `init` 建目录与忽略规则 → 跳过 `ledger upsert-task` 与 `preflight`（`ledger.json` 保持空骨架）→ 写 `briefs/T1.md` → 返回 `DISPATCH` → 验收 → `FINAL`（不强制 `report`/`summary.md`） |
| 多于 1 个任务，或存在依赖/并发可能 | 标准 | `init` → 写载荷并逐项 `ledger upsert-task` → `preflight` → 写简报 → 返回就绪 `DISPATCH` → 滚动验收/补位 → `report` |

- 轻量模式仍保持任务目录布局（`briefs/`、`reports/`、`verify/`、`inputs/`）与忽略规则不变
- 若验收/返工中发现需拆分、出现第二个任务或并发需要，在同一任务目录**升级**为标准模式：补写 ledger 任务与 `preflight`，后续按标准模式走，无需重新 `init`
- 轻量模式下 `ledger.json` 无任务记录，编排子代理恢复时靠 `briefs/`、`reports/`、`verify/` 与任务目录路径

## 6. 中断与恢复

- **主会话发起的编排子代理调用被中断/aborted**：不盲目重派 worker；主会话带 `task_dir` 重派全新编排子代理，由其核对 `ledger.json`（标准模式）、`reports/`、`verify/` 与 `git` 状态后决定下一步
- **worker 调用被中断**：主会话把中断情况作为短契约交回编排子代理；编排子代理核对台账 `in_progress` 任务、`reports/` 与已有子会话/后台结果，确认未运行后再给出新的 `DISPATCH` 工单
- **宿主不支持续用子代理会话**：所有状态以任务目录与 `wiki/` 为准；每次续派带 `task_dir` 重派全新编排子代理从磁盘恢复
- **编排子代理返回 `BLOCKED`**：主会话向用户报告 `summary`、`evidence` 与 `task_dir`；是否换新编排子代理重试一次由用户在对话中决定

## 7. wiki 规范

### 7.1 位置与结构

- 默认：`<项目根>/.agent/agent-orch/wiki/`（与 `<YYYYMMDD>-<slug>/` 任务目录同级；位于任务根内，沿用 `.git/info/exclude` 与任务根 `.gitignore` 的忽略，不写入版本库，不产生脏文件）
- 若项目已有约定的共享 wiki（如 `AGENTS.md` / `README.md` 指明路径或格式），优先写入该 wiki 并遵守其约定
- 结构：

```text
wiki/
├── index.md          # 按类别分组：每页链接 + 一行摘要
└── <topic-slug>.md   # 一页一事；相关页面互相链接
```

`index.md` 类别：决策 / 用户偏好与纠正 / 反复踩的坑 / 子系统与约定。`index.md` 示例：

```markdown
# Wiki 索引

## 决策
- [发布分支约定](release-branch.md) — 2026-12-25 起默认从 `release` 切出并快进合并

## 用户偏好与纠正
- [格式化工具偏好](format-preference.md) — 未配置 format gate 时用 prettier@3.9.10 检查改动文件

## 反复踩的坑
- [任务根忽略规则](task-root-ignore.md) — 用 `.git/info/exclude`，不修改 tracked `.gitignore`

## 子系统与约定
- [登录模块结构](auth-module.md) — 入口/测试/迁移链位置与唯一 owner 约定
```

### 7.2 写作规则

- **写历史，不写现在**：每条声明带日期与 commit 锚点，如 `2026-12-25 @ 3e9a24d：决定…`；无 commit 时注明工作区状态
- 旧记录不删；新事实另起一条并标注 `superseded by [<page>](<page>.md) @ <date>`（或 `superseded by <date> entry`）
- 只记可复用内容：决策、用户偏好/纠正、反复踩的坑、子系统与约定要点；不复制报告、issue、transcript 原文，只引用来源指针（路径 / URL / 编号）
- 一页一事，相关页面互链；新增页面要补进 `index.md`
- 页面正文示例：

```markdown
# 发布分支约定

- 2026-12-25 @ 3e9a24d：发布分支从 `release` 切出，集成完成后快进合并。（来源：`reports/20261225-release-flow/reports/T2.md`）
- 2026-12-28 @ a1b2c3d：临时 hotfix 改为从 `main` 切出并 cherry-pick 回 `release`；上条仅适用于常规发布，superseded by [hotfix 流程](hotfix-flow.md)。
```

### 7.3 读写与维护

- **只有编排子代理读写 wiki**；主会话与 worker 不读不写
- **查询**：拆解前先读 `wiki/index.md`，按需打开相关页面；把要点以指针（wiki 页面路径）写进 worker 简报，不粘整页内容
- **更新**：汇总阶段（或产生可复用决策时）追加带日期的条目；无内容可记时跳过并在 `FINAL` 中返回 `wiki_updated: []`
- **内联 lint**：每次更新顺手检查相关页有无矛盾、孤儿页、断链、被新事实推翻的记录，发现即标注或补链；不设独立 lint 轮次

## 8. 通用适配检查

- 只要求宿主提供：**独立上下文的子代理调用**与**结果取回**（同步或后台通知均可）
- 子代理会话续用是可选优化；不支持时凭 `task_dir` 重派并落盘恢复
- 不引入任何宿主专属字段、路径或配置说明
