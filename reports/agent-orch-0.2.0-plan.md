# agent-orch 0.2.0 方案：EA 式前台 + 子代理编排 + 项目 wiki

- 日期：2026-12-25
- 目标版本：`0.2.0`（基线：工作区 `0.1.1`；`HEAD` 的 `2.1.1` 与现有 `reports/` 报告不再作为本方案依据）
- 状态：方案定稿，待确认后实施；本文件落盘时未改动 `skills/` 与脚本
- 范围：仅本仓库的 `skills/agent-orch` 一个技能

## 1. 目标

调用 `agent-orch` 后，**主会话只做两件事：和用户对话、调度（派发/回收子代理并传递短契约）**。拆解、写简报、跑台账/`preflight`、验收、汇总、维护 wiki 全部交给子代理；同时保持原有的无冲突并发调度能力，并让单任务场景轻量化。

## 2. 已确认口径

| 项 | 决定 |
|----|------|
| 优化对象 | 只改 `skills/agent-orch`；验证有效后再考虑抽象成通用调用约定 |
| 采用 EA 的机制 | ① 主会话只调度 + 用户对话、实质工作交全新上下文子代理；② 持久 wiki 记忆。不做 retro、摩擦后环境提议、周期任务提议 |
| 机器与轻量化 | 流程分档：单任务/无可并发时走轻量模式；多任务才启用台账 + `preflight`。`references/scripts.md` 既有子命令、参数、JSON 字段、退出码、`ledger.json` schema、目录布局与忽略规则语义不变，只做加法（`needs_decision` 状态、`wiki/` 目录） |
| 主会话边界 | 拆解、写简报、跑台账/`preflight`、验收、汇总都交子代理；主会话只与用户对话、派发/回收子代理、转交短契约 |
| 调度架构 | 编排子代理 + 主会话传话（不要求宿主支持子代理再派发） |
| 用户决策 | 固化 `NEEDS_DECISION` 协议，并扩展 ledger 状态枚举 |
| 简单任务 | 删掉“简单任务不适用”例外：调用后所有实质工作都交子代理；手动调用规则不变 |
| 宿主适配 | 通用适配，不做任何宿主定制（不写 OpenCode/Claude Code/Codex 专属配置或说明） |
| wiki 位置 | 项目级本地 `<项目根>/.agent/agent-orch/wiki/`，沿用现有忽略规则不入库；若项目已有约定的共享 wiki，则优先用已有的 |
| 版本 | 基线 `0.1.1`，本轮目标 `0.2.0`（0.x 下 minor 承载破坏性调整） |
| 交付物 | 本方案文档；实施另行进行 |

## 3. 角色与职责

```text
用户 ⇄ 主会话（EA 前台：只对话 + 派单/转交短契约）
          │  派发 / 续用（带 task_dir 指针）
          ▼
       编排子代理（全新上下文；负责 init、拆解、简报、台账、preflight、验收、汇总、wiki）
          │  返回 DISPATCH 派单短契约
          ▼
       主会话 ──按清单并发派发──▶ worker 子代理（每个任务一个，全新上下文、只执行一次）
          ▲                           │ 回短契约（状态/路径/验证摘要/报告路径）
          └────── 原样转交 ◀──────────┘
```

### 3.1 主会话（EA 前台）

只做：

- 接收用户请求，原样交给编排子代理（附工作目录/项目根等指针）
- 收到 `NEEDS_DECISION` 时聚合成一轮问题问用户，把答复交回编排子代理
- 按 `DISPATCH` 清单并发派发 worker 子代理（上限沿用 5），把 worker 短契约原样转交编排子代理
- 收到 `FINAL` / `BLOCKED` 时向用户做简短汇报（结论、待决事项、`task_dir` 与报告指针）
- 用户追加或修改需求时转交编排子代理

不做：读仓库文件、拆解任务、写简报、跑 `orchestrator.mjs`、读写台账、读长报告、验收、汇总、读写 wiki。

主会话上下文只保留：用户对话、短契约、`task_dir` 等路径指针。

### 3.2 编排子代理

- 使用全新上下文；启动时读取技能目录的 `SKILL.md` / `references/` 与 `<taskDir>/wiki/index.md`
- 负责 `init`、拆解任务、写台账、写简报、跑 `preflight`、判冲突与就绪任务、验收 worker 产物、重试/升级/阻塞、生成 `summary.md`、更新 wiki
- 输出给主会话的只有短契约（不贴计划全文、台账全文、长报告）
- **不得再派发任何子代理**；需要执行/集成时，把任务作为 `DISPATCH` 工单交给主会话派发
- 所有恢复所需状态落在任务目录（`ledger.json`、`briefs/`、`reports/`、`verify/`、`inputs/`）与 `wiki/`，不依赖会话记忆

### 3.3 worker 子代理

- 全新上下文，只执行一次；读取分派的简报文件（`briefs/<task-id>.md`）
- 只在简报的专属写入范围内改动；完整报告写 `reports/<task-id>.md`，验证输出写 `verify/`（或按简报约定）
- 不得再派发子代理
- 只回短契约（见 §4.3）

## 4. 主会话 ↔ 子代理契约

### 4.1 主会话 → 编排子代理（首派）

提示词只含指针：读取技能目录 `SKILL.md` 与 `references/` 作为规范、用户请求原文、工作目录/项目根、可选 slug、短契约回报格式。不粘贴大段历史或计划。

续派：优先续用同一编排子代理会话；宿主不支持续用时，带同一 `task_dir` 路径重新派发全新编排子代理，由其从任务目录恢复。

### 4.2 编排子代理 → 主会话短契约

用 `kind` 区分状态：

```json
{ "kind": "DISPATCH", "task_dir": "...", "tickets": [ { "id": "T1", "brief": "briefs/T1.md" } ] }
{ "kind": "NEEDS_DECISION", "task_dir": "...", "questions": [ { "id": "Q1", "question": "...", "options": ["..."], "impact": "...", "recommendation": "..." } ] }
{ "kind": "BLOCKED", "task_dir": "...", "summary": "...", "evidence": "..." }
{ "kind": "FINAL", "task_dir": "...", "result": "...", "concerns": "...", "report": "summary.md", "wiki_updated": ["..."] }
```

- `DISPATCH.tickets` 只列当前就绪且无冲突的任务；编排子代理负责排序与冲突裁决，主会话只照单派发
- `NEEDS_DECISION.questions` 尽量聚合所有待决策问题，主会话一轮问用户
- 短契约只带路径与单行摘要，不粘贴报告/台账正文

### 4.3 worker 派发与回报

主会话给 worker 的提示：读取 `<taskDir>/briefs/<task-id>.md` 并按简报执行，只回短契约，不得再派发子代理。

worker 短契约状态（沿用现有并新增 `NEEDS_DECISION`）：

| 回报状态 | 写入 ledger 的 `status` | 处理者与动作 |
|----------|------------------------|---------------|
| `DONE` | `done` | 编排子代理核对产物与验证输出，通过后记入台账并重跑 `preflight` |
| `DONE_WITH_CONCERNS` | `done_with_concerns` | 先读 concerns；正确性/范围问题按未通过处理 |
| `NEEDS_CONTEXT` | `needs_context` | 编排子代理补齐上下文后换新 worker 重派 |
| `NEEDS_DECISION` | `needs_decision` | 编排子代理把问题摘要记入 `blocker` 并汇总返回主会话（`kind: NEEDS_DECISION`） |
| `BLOCKED` | `blocked` | 区分任务过大→拆分、缺信息→补上下文、计划有误→重新裁决；标阻塞上报 |

`NEEDS_DECISION` 回报附带：问题、选项、影响、建议；其余回报格式同现有短契约（状态、改动/产物路径、单行验证摘要、遗留问题、完整报告路径）。

### 4.4 用户决策回路

1. 编排子代理收到 `NEEDS_DECISION`（worker 或自身拆解遇到）→ 任务 ledger 状态置 `needs_decision`，问题摘要写入 `blocker`
2. 编排子代理把问题聚合为 `kind: NEEDS_DECISION` 返回主会话
3. 主会话一轮问用户，拿到答复后交回编排子代理（续用或带 `task_dir` 重派）
4. 编排子代理把决定写入 `inputs/<task-id>-decision.json` 作为台账更新载荷，把状态置回 `pending`/`in_progress` 并重跑 `preflight`；有长期价值的决定同步记入 wiki
5. 后续按正常流程重派（返工一律换新 worker）

### 4.5 中断与失败

- 主会话发起子代理调用被中断/aborted：不盲目重派；带 `task_dir` 重新派发编排子代理，由其核对台账/`reports/`/`verify/` 后恢复
- 编排子代理返回 `BLOCKED`：主会话向用户报告原因、证据与路径；是否换新编排子代理重试一次由用户在对话中决定
- 单个 worker 失败：编排子代理决定补上下文重派、拆任务或标阻塞；主会话不参与判断

## 5. 两种流程

### 5.1 标准模式（多任务或存在并发/依赖可能）

沿用现有全部机制：`init` → 逐项 `ledger upsert-task` → `preflight` → 简报 → 滚动并发派发（上限 5，任一任务验收后重跑 `preflight` 补位）→ 验收/集成 → `report --out summary.md`。唯一变化是角色：这些动作由编排子代理执行/汇报，主会话只照 `DISPATCH` 派发并转交短契约。

### 5.2 轻量模式（单任务、无可并发）

拆解结果只有 1 个任务、无前置依赖也无并发需求时：

- 仍执行 `init` 建任务目录并写入忽略规则（保持目录布局与忽略契约不变）；**跳过** 台账 `upsert-task` 与 `preflight`，`ledger.json` 保持空骨架
- 编排子代理写 `briefs/<task-id>.md` 并返回 `DISPATCH`；worker 照常写 `reports/<task-id>.md`、`verify/<task-id>.log`
- 编排子代理直接验收并返回 `FINAL`（不强制 `report --out summary.md`，未运行 `preflight` 时无需在汇总里标注）
- wiki 仅在存在可复用内容时更新，否则 `wiki_updated` 为空

### 5.3 升级条件

轻量模式若在验收/返工时发现任务需拆分、出现第二个任务或并发需求，编排子代理在同一任务目录内升级为标准模式：补写 ledger 任务与 `preflight`，之后全按标准模式走，无需重新 `init`。

## 6. wiki 设计

- **位置**：`<项目根>/.agent/agent-orch/wiki/`，与日期任务目录同级；沿用任务根的忽略规则，不写入版本库，不产生脏文件。若项目已有约定的共享 wiki（如 `AGENTS.md`/`README.md` 指明），优先写入该 wiki 并按其约定
- **结构**：

```text
.agent/agent-orch/wiki/
├── index.md          # 按类别分组的页面链接 + 每页一行摘要
└── <topic-slug>.md   # 一页一事，相关页面互链
```

- **index 类别**：决策 / 用户偏好与纠正 / 反复踩的坑 / 子系统与约定
- **写历史，不写现在**：每条声明带日期与 commit 锚点（如 `2026-12-25 @ 3e9a24d`；无 commit 时注明工作区状态）；旧记录不删，新增条目并标注 `superseded by <page/date>`
- **只记可复用的**：带日期的决策、用户偏好/纠正、反复问题、项目约定与子系统要点；不复制报告、issue、transcript 原文，只引用来源指针
- **读写者**：只有编排子代理读写 wiki。拆解前读 `index.md`，按需打开相关页，把要点以指针写进 worker 简报（不粘整页内容）；汇总阶段更新 wiki
- **Lint 内联**：更新时顺手检查相关页有无矛盾、孤儿页、断链、被新事实推翻的记录；不设独立 lint 轮次

## 7. 对现有文档与脚本的增量

### 7.1 契约口径

- **不变的契约**：`orchestrator.mjs` 既有子命令、参数、JSON 输出字段、退出码、`ledger.json` schema 与字段语义、任务目录布局与忽略规则（见 `references/scripts.md`）；冲突判定、并发上限 5、滚动调度规则；手动调用策略
- **只做的加法**：`STATUSES` 新增 `needs_decision`；任务根布局新增 `wiki/`；`SKILL.md` 与新参考文档描述 EA 前台、编排子代理、短契约与 wiki
- **`SKILL.md` 重写**：按新分工改写角色/流程/硬约束/失败处理；保持精简，细则放 `references/`

### 7.2 文件变更清单（实施时）

| 文件 | 改动 |
|------|------|
| `skills/agent-orch/SKILL.md` | 按新分工重写：EA 前台、编排子代理、worker、短契约、`NEEDS_DECISION`、轻量/标准双模式、wiki 指针；`metadata.version: "0.2.0"` |
| `skills/agent-orch/references/ea-protocol.md`（新增） | 角色表、主会话 ↔ 编排子代理短契约样例、编排子代理与 worker 提示模板、决策回路、中断恢复、wiki 规范 |
| `skills/agent-orch/references/conflict-and-batches.md` | 角色称谓改为编排子代理；补 `NEEDS_DECISION`、轻量模式、wiki 指针；既有冲突/简报/短契约语义保留 |
| `skills/agent-orch/references/scripts.md` | 只增补：状态枚举加 `needs_decision`、任务根布局加 `wiki/`；其余不变 |
| `skills/agent-orch/scripts/orchestrator.mjs` | `STATUSES` 增 `needs_decision`（校验、计数、报告自动生效）；其余行为不变；补最小回归测试（接受新状态、report 计数） |
| `skills/agent-orch/agents/openai.yaml` | 更新 `short_description` 反映新定位（25–64 字符） |
| `README.md` | 更新技能说明、目录结构、版本表为 `0.2.0` |
| `CHANGELOG.md`（新增） | 记录 `0.2.0`，并说明与历史 `2.x` 编号及 `0.1.1` 基线的关系 |

## 8. 实施顺序

1. 落 `0.1.1` 基线提交与 `CHANGELOG.md` 的基线说明
2. `orchestrator.mjs` 加 `needs_decision` + 最小测试；同步 `references/scripts.md` 增补
3. 新增 `references/ea-protocol.md`；改写 `references/conflict-and-batches.md`
4. 重写 `SKILL.md`（角色、双模式、短契约、决策回路、wiki）
5. 更新 `README.md`、`agents/openai.yaml`，版本统一为 `0.2.0`
6. 运行 `node scripts/check-skills.mjs`、脚本测试与一次端到端干跑（单任务轻量模式 + 多任务标准模式 + 一次 `NEEDS_DECISION` 回路）
7. 打 `v0.2.0` tag，按仓库现有做法重跑 SkillEvaluator 并归档新报告

## 9. 验收标准

1. 主会话全程只有：用户对话、子代理派发/回收、短契约转交；不读仓库文件、不跑 `orchestrator.mjs`、不读写台账、不读长报告、不写 wiki
2. 编排子代理独立完成 `init`、拆解、简报、台账、`preflight`、验收、汇总与 wiki；从不派发子代理；只回短契约
3. 轻量模式：单任务不写 ledger 任务、不跑 `preflight`，任务目录/简报/报告/验证日志齐全；多任务走标准模式，保持上限 5 的滚动补位
4. `needs_decision`：`ledger upsert-task` 接受该状态，report 计数包含；`NEEDS_DECISION` 回报 → 主会话一轮问用户 → 决定落盘 → 重排的端到端链路可用
5. wiki：按 §6 建 `index.md` 与页面；写入后 `git status --porcelain` 不因 wiki/wiki 目录变脏；链接有效；旧记录保留并标注 supersedes；主会话与 worker 不写 wiki
6. 版本一致性：`SKILL.md` 的 `metadata.version`、README 版本表、CHANGELOG、tag 均为 `0.2.0`；`node scripts/check-skills.mjs` 通过
7. 通用性：不引入任何宿主专属配置或说明；只依赖“独立上下文的子代理调用 + 取回结果”，会话续用仅作可选优化（无续用时可凭 `task_dir` 重派恢复）
8. 既有契约回归：既有 CLI 参数/JSON 字段/退出码/台账字段与 schema/忽略行为不变；除 `needs_decision` 外脚本无行为差异

## 10. 非目标与风险

**非目标**

- 不做 retro、摩擦后环境改进提议、周期任务提议
- 不做 OpenCode / Claude Code / Codex 的个性化适配
- 不改手动调用策略（`disable-model-invocation: true` + `allow_implicit_invocation: false`）
- 不做用户级/全局 wiki，不把 wiki 纳入版本库
- 不并入 `reports/agent-orch-research.md` 中的脚本健壮性事项（`report --out` 限制、`init` 回滚、并发锁等），另行排期

**风险与应对**

| 风险 | 应对 |
|------|------|
| 主会话被 worker 或编排子代理的长输出污染 | 所有派发提示与简报强制“只回短契约”；主会话不打开 `reports/`；编排子代理不向主会话粘贴计划/台账 |
| 宿主不支持续用子代理会话 | 状态全部落盘；续派时带 `task_dir` 重派全新编排子代理，首步从任务目录恢复 |
| 轻量模式被滥用导致多任务漏台账 | 仅严格满足“单任务、无依赖、无并发”才轻量；拆分/第二个任务出现即升级标准模式并补台账 |
| wiki 变成第二份报告或噪声 | 只记可复用内容；更新时内联 lint；无内容时 `wiki_updated: []` |
| 版本与旧报告错配（工作区 0.1.1 vs HEAD 2.1.1） | 实施第 1 步先固定基线并写明 CHANGELOG 关系，完成后针对新标签重跑评测 |
