---
name: agent-orch
description: EA 式多代理调度（仅手动触发）：需要主会话只与用户对话和派单、由子代理承担拆解/简报/台账/preflight/验收/汇总与项目 wiki 时手动调用。主会话上下文保持干净，子代理全新上下文、短契约回报，无冲突任务滚动并发（上限 5）。
metadata:
  author: phinnpeng
  version: "0.2.0"
  tags: "multi-agent, orchestration, concurrency, ea, task-ledger, wiki"
disable-model-invocation: true
---

# Agent Orch

## 目的

1. **主会话只做两件事**：与用户对话、调度（派发/回收子代理并传递短契约）；不读仓库、不跑脚本、不读写台账、不验收、不汇总。
2. **子代理完成所有实质工作**：编排子代理负责 `init`、拆解、简报、台账、`preflight`、验收、汇总与 wiki；worker 子代理按简报执行单个任务。
3. **上下文干净、无冲突并发、跨会话记忆**：子代理全新上下文、产物落文件、短契约回报；单文件单写者，滚动并发上限 5；项目级 wiki 记录决策与经验。

## 何时使用

- 用户手动调用 `@agent-orch`，需要主会话保持干净上下文，把任务交给子代理拆解、并发推进、验收与汇总
- 需要判断多件工作能否并发、避免文件/共享资源冲突，或需要把决策与经验记入项目 wiki

**不适用**：纯闲聊、无需子代理的事实问答；需要用户本人拍板的决策由主会话问用户，不交子代理。

**手动调用**：本技能已设置 `disable-model-invocation: true`，并同步 `agents/openai.yaml` 的 `policy.allow_implicit_invocation: false`；只有用户显式点名 / `@agent-orch` / 平台技能选择器才会加载，不随普通任务自动触发。

## 前置条件

- Node.js ≥ 18（运行 `scripts/orchestrator.mjs`，零第三方依赖）与 PATH 中的 `git`（编排子代理使用脚本时要求）。
- 宿主支持**独立上下文的子代理调用并取回结果**（同步或后台通知均可）；子代理会话续用是可选优化，不支持续用时凭 `task_dir` 重派恢复。
- 允许写入当前工作区的 `.agent/agent-orch/`（任务目录与 wiki）。
- 不需要 API key 或外部服务；不引入任何宿主专属配置（通用适配）。

## 硬约束

角色分工：

| 角色 | 只做什么 | 绝不做 |
|------|----------|--------|
| **主会话（EA 前台）** | 与用户对话；派发/续派编排子代理与 worker；按清单并发派单；转交短契约；聚合 `NEEDS_DECISION` 一轮问用户并回传答复；简短汇报 | 读仓库或长报告；拆解；写简报；运行 `orchestrator.mjs`；读写 `ledger.json`；验收；汇总；读写 wiki；自行修改任务内容 |
| **编排子代理** | `init`、拆解、写简报与台账、`preflight`、验收、重试裁决、`report`、汇总、wiki 读写 | 再派发任何子代理（含 reviewer/helper）；直接与用户对话；把长报告/台账粘贴给主会话 |
| **worker 子代理** | 按 `<taskDir>/briefs/<task-id>.md` 执行单个任务一次，产物与完整报告落文件，只回短契约 | 再派发子代理；越出 `write_scope` 修改；读写 wiki；直接与用户对话 |

硬约束：

- 主会话上下文只进：用户对话、短契约、`task_dir` 等路径指针。所有实质工作（含拆解、简报、台账、`preflight`、验收、汇总、wiki）归子代理。
- 每个子代理使用**全新上下文**；编排子代理靠 `SKILL.md` 与 `references/` 的指针启动，worker 只靠简报获得信息（简报给路径与指针，不粘贴大段历史或整份计划）。完整报告写 `reports/<task-id>.md`，主会话不读长报告。
- **派发链**：主会话派发编排子代理；编排子代理返回 `DISPATCH` 工单；主会话照单并发派发 worker（同一消息内并行）；worker 短契约交回编排子代理。子代理不得再派发子代理。
- **并发**：只有无依赖、写入范围不相交、不争用独占资源的任务才能并发；单文件单写者，同时运行上限 **5**。冲突判定、就绪清单与滚动补位只由编排子代理通过 `preflight` 计算；主会话不自行判断、不增删工单。
- **状态权威**：`ledger.json` 由编排子代理通过 `scripts/orchestrator.mjs` 读写；脚本失败时读取 stdout JSON 的 `error` 修复后重跑，禁止静默退回手写台账。主会话与 worker 不碰台账。
- **轻量化（流程分档）**：拆解结果只有 **1 个任务且无依赖、无并发需要** 时走轻量模式：仍执行 `init` 建任务目录与忽略规则，但跳过 `ledger upsert-task` 与 `preflight`（`ledger.json` 保持空骨架），直接写简报 → 派 worker → 验收 → `FINAL`。出现第二个任务、任务拆分或并发需要时，在同一任务目录升级为标准模式并补台账与 `preflight`。
- **用户决策**：遇到需用户拍板的问题（worker 或编排子代理发现），由编排子代理把任务状态置 `needs_decision`、问题摘要写入 `blocker` 并返回 `kind: "NEEDS_DECISION"`；主会话聚合成一轮问题问用户并把答复交回；编排子代理把决定写入 `inputs/<task-id>-decision.json` 后恢复任务。主会话不直接改台账。
- **任务目录**：默认 `<项目根>/.agent/agent-orch/<YYYYMMDD>-<slug>/`（worktree 中取该 worktree 根）；任务根若在 git 仓库内，`init` 校验忽略规则失败时立即停止，不得派发。任务目录根只允许 `ledger.json` 与可选 `summary.md`；其他文件进 `briefs/`、`reports/`、`verify/`、`inputs/` 或可选 `scripts/`。忽略规则默认写 `.git/info/exclude`，不修改项目 `.gitignore`。
- **wiki**：位置 `<项目根>/.agent/agent-orch/wiki/`（与日期任务目录同级，沿用任务根忽略规则，不入库；项目已有约定共享 wiki 时优先用它）。只由编排子代理读写；规范见 [references/ea-protocol.md](references/ea-protocol.md)。

## Instructions（工作流程）

完整角色职责、短契约样例、提示模板、决策回路与 wiki 规范见 [references/ea-protocol.md](references/ea-protocol.md)。

### 主会话（EA 前台）

1. **接单并派发编排子代理**：把用户请求原文、工作目录/项目根、技能目录等指针交给全新上下文的编排子代理，要求它先读 `SKILL.md` 与 `references/`；不自行拆解或调查。
2. **响应编排子代理的短契约**：
   - `kind: "DISPATCH"`：按 `tickets` 清单在同一消息里并发派发 worker 子代理（每个任务一个全新 worker，提示“读取 `<taskDir>/briefs/<task-id>.md` 并执行；不得再派发子代理；只回短契约”）；收到任一 worker 短契约就原样转交编排子代理（优先续用同一编排会话，否则带 `task_dir` 重派），不等待整批。
   - `kind: "NEEDS_DECISION"`：把 `questions` 聚合成**一轮**问题问用户；拿到答复后交回编排子代理。
   - `kind: "BLOCKED"`：向用户报告原因、证据与 `task_dir`；是否重试由用户决定。
   - `kind: "FINAL"`：向用户做简短汇报：结论、`concerns`、`task_dir`、报告指针（`report` 路径）。
3. **最小上下文**：只保留短契约与路径指针；不打开 `reports/`、不读 `ledger.json`、不运行脚本、不写 wiki。
4. **中断恢复**：子代理调用被中断/aborted 时，不盲目重派 worker；带 `task_dir` 重派全新编排子代理，由其从任务目录恢复。

### 编排子代理

1. **启动/恢复**：读取技能目录的 `SKILL.md`、`references/ea-protocol.md`、`references/conflict-and-batches.md`、`references/scripts.md` 与 `wiki/index.md`；续派时先检查 `task_dir` 中 `ledger.json`、`briefs/`、`reports/`、`verify/`、`inputs/` 后继续。
2. **判模式并初始化**：`node scripts/orchestrator.mjs init --slug <kebab-slug> [--task-root <dir>]`，读返回的 `task_dir`；拆解后确定轻量模式（单任务无依赖无并发）或标准模式。
3. **派发准备**：
   - 标准模式：按 [references/conflict-and-batches.md](references/conflict-and-batches.md) 写任务载荷到 `inputs/` 并逐项 `ledger upsert-task` → `preflight` → 写 `briefs/<task-id>.md` → 返回就绪工单 `DISPATCH`（不超过可用并发位，上限 5；滚动补位）。
   - 轻量模式：跳过台账与 `preflight`；写 `briefs/<task-id>.md`，返回 `DISPATCH`；验收后直接返回 `FINAL`。
4. **验收与重排**：按验收标准核对产物与验证输出（不以 worker 自述为准），单任务验证输出写 `verify/<task-id>.log`，集成/全量验证写 `verify/final-<scope>.log`；标准模式每次 `ledger upsert-task` 后重跑 `preflight` 并返回下一步工单；返工一律换新 worker，重试一次仍失败标 `blocked` 上报。
5. **用户决策**：按硬约束中的决策回路处理 `NEEDS_DECISION`；决定落盘后才恢复任务。
6. **收尾**：标准模式运行 `node scripts/orchestrator.mjs report --task-dir <taskDir> [--out summary.md]`；汇总阶段按 [references/ea-protocol.md](references/ea-protocol.md) 更新 wiki（仅记可复用内容，无内容则跳过）；返回 `FINAL`，附 `task_dir`、`report`（若生成）、`concerns` 与 `wiki_updated`。

## 可用脚本

脚本只由**编排子代理**运行（主会话与 worker 不调用）。全部要求 Node ≥ 18，stdout 恒为 JSON，退出码 `0` 成功、`1` 校验/冲突/git 失败、`2` 参数/环境错误；完整契约见 [references/scripts.md](references/scripts.md)。

| 脚本 | 用途 |
|------|------|
| `scripts/orchestrator.mjs init` | 创建任务目录、`ledger.json`、`briefs/reports/verify/inputs` 与忽略规则（默认 `.git/info/exclude`） |
| `scripts/orchestrator.mjs ledger validate` | 校验 `ledger.json` schema、任务引用与依赖无环 |
| `scripts/orchestrator.mjs ledger upsert-task` | 新增或部分更新任务（输入 JSON 放 `inputs/`）；状态含 `needs_decision` |
| `scripts/orchestrator.mjs preflight` | 计算冲突、建议波次、`max_parallel` 与串行化警告（标准模式） |
| `scripts/orchestrator.mjs report` | 生成 Markdown 汇总（可 `--out summary.md`；标准模式） |

## Examples（使用示例）

```text
用户：@agent-orch 重构登录模块并补齐测试
主会话 → 派发编排子代理（技能目录/请求原文/工作目录指针）
编排子代理 → init + 拆解 + 写台账/briefs + preflight → 返回 DISPATCH [T1, T2]
主会话 → 同消息并发派发 worker(T1)、worker(T2)
worker(T1) → 短契约 DONE ... → 主会话原样转交编排子代理
编排子代理 → 验收 T1 + ledger upsert-task/preflight → 返回下一批 DISPATCH 或 NEEDS_DECISION
编排子代理 → 全部完成后 report + 更新 wiki → FINAL
主会话 → 简短汇报用户（结论、concerns、task_dir、summary.md）
```

决策回路示例：

```text
编排子代理 → NEEDS_DECISION: [Q1. 发布分支选 main 还是 release？...]
主会话 → 一轮问用户 → 用户答复
主会话 → 交回编排子代理 → 写 inputs/T1-decision.json → 恢复任务并重排
```

轻量模式示例：拆解为单个任务且无并发 → `init` → 写 `briefs/T1.md` → `DISPATCH` → worker → 验收 → `FINAL`（不写台账、不跑 `preflight`）。

## 派发简报与短契约

**编排子代理写给 worker 的简报（`briefs/<task-id>.md`）必填**：

- 任务 ID、目标与必要背景（只给事实和路径，不替 worker 做完调查）
- 输入路径与前序约定（指针，不粘历史）；当前 `task_dir`
- **专属写入范围**与禁止触碰范围；声明「范围外需要改动时停下回报，不得擅自修改」
- 声明「**你不得再派发子代理**（包括 reviewer、helper）」
- 验收标准与验证命令；`verify_commands` 至少包含一项针对改动语言的快速格式/静态检查（如 `npx prettier@3.9.10 --check <改动文件>` 或仓库 format gate），不能只有目标单测
- 产物/完整报告路径 `reports/<task-id>.md`
- 短契约回报格式（状态 + 改动/产物路径 + 单行验证摘要 + 遗留问题 + 完整报告路径；`NEEDS_DECISION` 另附问题/选项/影响/建议）

**worker 短契约状态**：`DONE` / `DONE_WITH_CONCERNS` / `NEEDS_CONTEXT` / `NEEDS_DECISION` / `BLOCKED`；完整报告写文件，不贴长文。

**编排子代理 → 主会话短契约**：`kind` 为 `DISPATCH` / `NEEDS_DECISION` / `BLOCKED` / `FINAL`，只带路径与单行摘要；字段见 [references/ea-protocol.md](references/ea-protocol.md)。

## 失败处理

| 回报/事件 | 编排子代理写回 `status` | 处理 |
|----------|------------------------|------|
| `DONE` | `done` | 核对产物与验证输出，通过后更新台账并重跑 `preflight`，立即返回下一批就绪工单 |
| `DONE_WITH_CONCERNS` | `done_with_concerns` | 先读 concerns；涉及正确性/范围问题按未通过处理 |
| `NEEDS_CONTEXT` | `needs_context` | 补齐缺失上下文后换新 worker 重派 |
| `NEEDS_DECISION` | `needs_decision` | 问题摘要写 `blocker`；返回 `NEEDS_DECISION` 给主会话问用户；决定落盘后恢复并重排 |
| `BLOCKED` | `blocked` | 区分任务过大→拆分、缺信息/需更强模型→补充或上报、计划有误→重新裁决；标阻塞上报 |

- 不符验收则换新 worker 重派一次（`upsert-task` 增加 `retries` 并写入 `blocker`）；仍失败标阻塞上报。
- 编排子代理调用被中断：主会话带 `task_dir` 重派编排子代理，由其核对任务目录后恢复，不盲目重派 worker。
- 脚本失败返回非 0：编排子代理读取 stdout JSON 的 `error.code`/`error.message` 修复后重跑，不静默退回手写台账。

## 原则

- **主会话只对话 + 调度**：不读仓库、不跑脚本、不碰台账、不验收、不碰 wiki。
- **编排与执行分离**：编排子代理只编排不派子代理、不执行任务；worker 只执行一个任务一次。
- **主上下文只进短契约**：全新上下文、指针式简报、产物落文件、按需定点读取。
- **能并发就并发**：由编排子代理用 `preflight` 判定；无冲突任务滚动补位，上限 5；拿不准按冲突串行。
- **写入范围互斥**：单文件单写者；任务设计最大化并发（真实依赖才 `depends_on`，同仓库并发用独立 worktree/分支令牌）。
- **轻量分档**：严格单任务走轻量；拆出多任务即升级标准模式。
- **状态只落脚本台账**：标准模式以 `ledger.json` 为唯一权威；轻量模式台账为空骨架。
- **wiki 写历史**：日期 + commit 锚定，旧记录不删并标注 supersedes；不复制报告/issue/transcript 原文。
- **任务文件不入库**：只忽略当前技能任务根（含 wiki）；失败不静默、任务目录不自动清理。

## 已知限制

- 依赖宿主提供“全新上下文的子代理调用并取回结果”；无此能力的宿主无法执行本流程。
- 子代理不能再派发；编排子代理与 worker 之间靠主会话传话，每次调度多一轮往返。
- 主会话不直接验收或读产物；验收结论以编排子代理的短契约为准，需要细节时按指针定点读取。
- 冲突判定基于静态 `write_scope`/`shared_resources`，保守串行化，不理解运行时动态锁；worktree 只隔离工作区，不消除合并冲突。
- 同时运行上限 5；超过时排队，由编排子代理滚动补位。
- 轻量模式只限“单任务、无依赖、无并发需要”，多任务一律标准模式。
- wiki 只在项目本地保留（已忽略、不入库），不跨项目共享；不做独立 lint 轮次，不做 retro/摩擦提议/周期任务。

## 故障排查

| 现象 | 原因 | 处理 |
|------|------|------|
| 宿主无子代理能力 / 无法取回结果 | 宿主不支持独立上下文子代理 | 无法按本技能执行，换支持子代理的宿主或人工执行 |
| 编排子代理调用被中断/aborted | 平台中断 | 主会话带 `task_dir` 重派编排子代理，从任务目录恢复；不盲目重派 worker |
| 编排子代理会话丢失 | 宿主不支持续用会话 | 带 `task_dir` 重派全新编排子代理，读台账/briefs/reports/verify 恢复 |
| `init` 报 `NOT_IGNORED` 或 `TASK_ROOT_TRACKED` | 任务根未被忽略或包含已跟踪文件 | 检查 `.git/info/exclude`；已跟踪时先 `git rm -r --cached <path>` |
| `preflight` 返回 `DEPENDENCY_CYCLE` / `UNKNOWN_DEPENDENCY` / `SCHEDULE_CYCLE` | `depends_on` 引用错误或冲突串行成环 | 修正任务依赖或调整登记顺序后重跑 `preflight` |
| `preflight` 出现 `NO_PARALLELISM` / `SHARED_RESOURCE_ALL` / `CHAINED_DEPENDENCIES` | 任务被依赖或共享令牌串行化 | 拆分独立 worktree/分支令牌、去掉非真实依赖；确属串行才继续 |
| 脚本失败返回非 0 | 参数、schema 或 git 状态校验失败 | 读取 stdout JSON 的 `error.code`/`error.message`，修复后重跑，禁止静默退回手写台账 |
| wiki 写入后 `git status` 变脏 | wiki 未落在忽略范围 | 确认 `wiki/` 位于 `.agent/agent-orch/` 任务根内且忽略规则生效 |

## 参考

- 角色协议、短契约样例、提示模板、决策回路与 wiki 规范：[references/ea-protocol.md](references/ea-protocol.md)
- 冲突判定、滚动调度、简报/回报与上下文规则：[references/conflict-and-batches.md](references/conflict-and-batches.md)
- 脚本用法、JSON 契约与 `ledger.json` schema：[references/scripts.md](references/scripts.md)
