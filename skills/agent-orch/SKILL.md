---
name: agent-orch
description: 多代理编排技能（仅手动触发）：主工作流保持干净上下文，按依赖、写入范围与共享资源规避冲突，滚动并发派发子代理并统一验收汇总。当你需要拆解多个任务并发调度子代理时手动调用。
metadata:
  author: phinnpeng
  version: "0.1.1"
  tags: [multi-agent, orchestration, concurrency, task-ledger]
disable-model-invocation: true
---

# Agent Orch

## 目的

1. **主代理上下文干净、无污染**：主代理只保留调度信息；调查、实现、排查、大量分析交子代理，产物落文件，只回短契约。
2. **并发执行、无冲突**：在无依赖、写入范围不相交、不争用独占资源的前提下滚动并发推进（上限 5），不用批次屏障人为串行。

## 何时使用

- 用户要求多代理 / 并发 / 并行推进，或任务可拆成多个独立交付物
- 需要判断多件工作能不能同时做、会不会互相踩文件或资源
- 使用 `/subagents` 一类调度入口时的行为规范

**不适用**：只有一个明确交付物的简单任务；需要用户本人确认的决策（由主代理确认，不派子代理）。

**手动调用**：本技能已设置 `disable-model-invocation: true`，并同步 `agents/openai.yaml` 的 `policy.allow_implicit_invocation: false`；只有用户显式点名 / `@agent-orch` / 平台技能选择器才会加载，不随普通任务自动触发。

## 前置条件

- Node.js ≥ 18（运行 `scripts/orchestrator.mjs`，零第三方依赖）。
- `git` 可执行文件在 PATH 中（用于定位项目根、设置 `.git/info/exclude` 与校验忽略规则）；非 git 目录仅限 `--task-root` 逃生口。
- 宿主支持并发子代理调用（同一消息/同一 `execute` 中并行 `subagent`），且允许写入当前工作区的 `.agent/agent-orch/`。
- 不需要 API key 或外部服务；子代理的验证命令按项目自身环境准备。

## 硬约束

- 主代理只做规划、判冲突、派发、只读检查、验收、汇总；调查、实现、修复、跨文件分析交子代理。允许轻量写：任务目录内台账/简报/输入载荷/验证日志/辅助脚本；交付物修改交子代理。
- 子代理使用**全新上下文**，不继承主会话历史；简报给路径与指针，不粘贴大段历史或整份计划；完整报告落 `reports/<task-id>.md`，只回短契约。主代理不整篇读长报告。
- 只有**无依赖 + 写入范围不相交 + 不争用独占资源**的任务才能并发；拿不准按冲突串行；单文件单写者；同时运行上限 **5**。
- **滚动调度**：收到任一子代理结果就验收并更新台账，随即重跑 `preflight`；只要运行中任务数 < 5 且出现新就绪任务就立即补位派发，不等待整批结束。
- **任务设计必须最大化并发**：只有真实产物依赖才写 `depends_on`；需要并发修改同一仓库的任务使用独立 git worktree/分支与不同 `worktree:<id>` 共享资源令牌；不得给无冲突任务挂同一共享资源令牌（同一 worktree 令牌的任务天然串行）。
- 子代理不得再派发子代理（含 reviewer/helper）；审查与集成由调度者另派。
- 所有机械状态操作必须走 `scripts/orchestrator.mjs`：`ledger.json` 是唯一权威台账，不手写/不手改；脚本失败时按 stdout 的 `error` 修复后重跑，禁止静默退回手写流程。
- **任务目录约定**：默认 `<项目根>/.agent/<skill>/<YYYYMMDD>-<slug>/`（本技能为 `<项目根>/.agent/agent-orch/<YYYYMMDD>-<slug>/`）；在 git worktree 中项目根取当前 worktree 根，任务目录仍位于该 worktree 下的 `.agent/agent-orch/`。忽略规则默认写入 `.git/info/exclude`，不修改项目 `.gitignore`。任务目录根只允许 `ledger.json` 与可选 `summary.md`；子目录固定为 `briefs/`、`reports/`、`verify/`、`inputs/`，可选 `scripts/`。
- 任务根若在 git 仓库内，`init` 校验忽略规则失败（已被跟踪/未忽略）时立即停止，不得派发。

## Instructions（工作流程）

以下命令在技能目录下执行（`scripts/orchestrator.mjs`、`references/` 相对 `SKILL.md` 所在目录；`<taskDir>` 为 `init` 返回的 `task_dir`）。脚本要求 Node ≥ 18，stdout 恒为 JSON。

1. **初始化任务目录**
   ```bash
   node scripts/orchestrator.mjs init --slug <kebab-slug> [--skill agent-orch] [--task-root <dir>]
   ```
   从 JSON 读取 `task_dir`。默认任务根为 `<项目根>/.agent/<skill>/`，任务目录为 `<任务根>/<YYYYMMDD>-<slug>/`；在 worktree 中运行时任务目录落在该 worktree 根下的 `.agent/agent-orch/`。`--task-root` 仅作非 git 仓库或特殊情况的逃生口，普通仓库任务不要用仓库外临时目录。`init` 同时创建 `ledger.json`、`briefs/`、`reports/`、`verify/`、`inputs/`，并向 `.git/info/exclude` 写入只针对当前技能任务根的忽略条目（所有 worktree 共享；不可写时才回退项目根 `.gitignore`）。

2. **拆解交付单元并写台账**
   每项任务写清 `id / goal / depends_on / write_scope / forbidden / shared_resources / acceptance / verify_commands / artifacts`（语义见 [references/conflict-and-batches.md](references/conflict-and-batches.md)）。输入 JSON 一律放 `<taskDir>/inputs/<task-id>[-<purpose>].json`（如 `T1.json`、`T1-done.json`、`T1-session.json`），禁止在任务目录根散落临时 JSON。逐项写入：
   ```bash
   node scripts/orchestrator.mjs ledger upsert-task --task-dir <taskDir> --input <taskDir>/inputs/T1.json
   ```
   状态更新用同一命令的**部分字段**（如 `{"id":"T1","status":"in_progress","session_id":"ses_...","retries":1,"blocker":"..."}`）。`verify_commands` 至少包含一项针对改动语言的快速格式/静态检查（如 `npx prettier@3.9.10 --check <改动文件>` 或仓库 format gate），不能只有目标单测。每次写入都会使 `preflight` 过期。

3. **冲突预检与并发提示**
   ```bash
   node scripts/orchestrator.mjs preflight --task-dir <taskDir>
   ```
   读取返回的 `batches`、`conflicts`、`dependencies`、`max_parallel`、`warnings`。`batches` 是建议波次而非屏障。`warnings`（`NO_PARALLELISM` / `SHARED_RESOURCE_ALL` / `CHAINED_DEPENDENCIES`）说明计划被串行化：优先修正任务设计（拆分独立 worktree/分支令牌、去掉非真实依赖）；确属串行才继续。命令返回非 0（依赖环、未知依赖、冲突成环）时不得派发，先修正任务定义或登记顺序。

4. **滚动并发派发**
   以最新 `preflight` 为准，对所有已就绪（前置已完成、与运行中任务无冲突）的 `pending` 任务：先把简报写入 `<taskDir>/briefs/<task-id>.md`，并用 `upsert-task` 预置 `status: "in_progress"`、`session_id: null`；再在**同一条消息**里并发发起多个子代理调用（同时运行上限 5），返回后补 `session_id`。若调用被平台中断/aborted，不得盲目重派：先检查台账中 `in_progress` 任务、`reports/` 与已有子会话/后台结果，确认未在运行后再重派。收到任一子代理结果就验收该任务并更新台账，随即重跑 `preflight`；只要运行中任务数 < 5 且出现新就绪任务，立即补位派发，不等待其他运行中任务。等待期间不空轮询，先处理已返回结果或做验收准备。

5. **验收、集成与汇报**
   按验收标准核对产物与验证输出；单任务验证输出写 `<taskDir>/verify/<task-id>.log`，集成/全量验证输出写 `<taskDir>/verify/final-<scope>.log`。多个产物需合并或联调时另派集成子代理在已验收产物上按序集成。最后生成汇总：
   ```bash
   node scripts/orchestrator.mjs report --task-dir <taskDir> [--out summary.md]
   ```
   把返回 JSON 的 `markdown` 作为汇报主体，附上 `task_dir`（任务目录保留，不自动删除）。`summary.md` 是任务目录根唯一允许的可选文件。

其他命令：`ledger validate --task-dir <taskDir>`；`node scripts/orchestrator.mjs help`。完整用法、退出码与 schema 见 [references/scripts.md](references/scripts.md)。

## 可用脚本

| 脚本 | 用途 |
|------|------|
| `scripts/orchestrator.mjs init` | 创建任务目录、`ledger.json`、`briefs/reports/verify/inputs` 与忽略规则（默认 `.git/info/exclude`） |
| `scripts/orchestrator.mjs ledger validate` | 校验 `ledger.json` schema、任务引用与依赖无环 |
| `scripts/orchestrator.mjs ledger upsert-task` | 新增或部分更新任务（输入 JSON 放 `inputs/`） |
| `scripts/orchestrator.mjs preflight` | 计算冲突、建议波次、`max_parallel` 与串行化警告 |
| `scripts/orchestrator.mjs report` | 生成 Markdown 汇总（可 `--out summary.md`） |

全部命令要求 Node ≥ 18，stdout 恒为 JSON，退出码 `0` 成功、`1` 校验/冲突/git 失败、`2` 参数/环境错误；完整参数见 [references/scripts.md](references/scripts.md)。

## Examples（使用示例）

```bash
node scripts/orchestrator.mjs init --slug fix-login
# 读取返回的 task_dir，写入 inputs/T1.json 后：
node scripts/orchestrator.mjs ledger upsert-task --task-dir <taskDir> --input <taskDir>/inputs/T1.json
node scripts/orchestrator.mjs preflight --task-dir <taskDir>
# 按返回的 batches/conflicts 并发派发子代理；验收后更新台账并重跑 preflight
node scripts/orchestrator.mjs report --task-dir <taskDir> --out summary.md
```

## 派发简报与短契约

简报必填：

- 任务 ID、目标与必要背景（只给事实和路径，不替它做完调查）
- 输入路径与前序约定（指针，不粘历史）；当前任务目录与已就绪状态
- **专属写入范围**与禁止触碰范围；声明「范围外需要改动时停下回报，不得擅自修改」
- 声明「**你不得再派发子代理**（包括 reviewer、helper），审查与集成由调度者另派」
- 验收标准与验证命令；`verify_commands` 至少包含一项针对改动语言的快速格式/静态检查（前端如 `npx prettier@3.9.10 --check <改动文件>` 或仓库 format gate），不能只有目标单测；产物/完整报告路径 `reports/<task-id>.md`
- 短契约回报格式：`DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED` + 改动/产物路径 + 单行验证摘要 + 遗留问题 + 完整报告路径（完整报告写文件，不贴长文）

## 失败处理

| 回报状态 | 写回 `status` | 处理 |
|----------|---------------|------|
| `DONE` | `done` | 核对产物与验证输出，通过后更新台账并重跑 `preflight`，立即补位派发已就绪任务 |
| `DONE_WITH_CONCERNS` | `done_with_concerns` | 先读 concerns；涉及正确性/范围问题按未通过处理 |
| `NEEDS_CONTEXT` | `needs_context` | 补齐缺失上下文后换新子代理重派 |
| `BLOCKED` | `blocked` | 区分任务过大→拆分、缺信息/需更强模型→补充条件或上报、计划有误→重新裁决 |

不符则换新子代理重派一次（`upsert-task` 增加 `retries` 并写入 `blocker`）；仍失败标阻塞上报（已尝试方案、产物位置、失败证据、建议），不静默丢弃。一个子代理只执行一次，返工一律换新子代理并附上台账/简报/报告路径。

## 原则

- **只调度不抢活**：实质执行交子代理；主代理只做规划、判冲突、只读检查、验收与汇总。
- **主上下文只进调度信息**：新鲜上下文、指针式简报、产物落文件、短契约回报、按需读取。
- **能并发就并发**：无冲突任务滚动补位并发推进，上限 5；拿不准按冲突串行；不用批次屏障人为阻塞。
- **写入范围互斥**：单文件单写者，专属写入范围与禁止触碰范围写进简报。
- **任务目录固定落根**：默认 `.agent/<skill>/`，worktree 下同样位于该 worktree 的 `.agent/<skill>/`；忽略走 `.git/info/exclude`；任务目录根只留 `ledger.json` 与可选 `summary.md`。
- **状态只落脚本台账**：`ledger.json` 由 `orchestrator.mjs` 读写，派发前以 `preflight` 结果为准。
- **任务文件不入库**：只忽略当前技能任务根；失败不静默、任务目录不自动清理。

## 已知限制

- 同时运行上限 5；超过时排队，按滚动调度补位。
- 冲突判定基于静态 `write_scope`/`shared_resources`，保守串行化，不理解运行时动态锁。
- worktree 只隔离工作区，不消除合并冲突；合并仍需集成子代理。
- 子代理不能再派发子代理；复杂调查需由主代理拆成多个独立任务。
- 任务目录与 `ledger.json` 不自动清理；每次 `upsert-task` 后 `preflight` 过期，必须重跑。

## 故障排查

| 现象 | 原因 | 处理 |
|------|------|------|
| `init` 报 `NOT_IGNORED` 或 `TASK_ROOT_TRACKED` | 任务根未被忽略或已包含已跟踪文件 | 检查 `.git/info/exclude`；已跟踪时先 `git rm -r --cached <path>` |
| 写入前 preflight 报 `WORKTREE MOVED` | 有本会话外的新脏文件或 `.gitignore` 被改 | 不要用外部 `--task-root` 规避；确认脏路径来源，按仓库 preflight 流程处理 |
| `preflight` 返回 `DEPENDENCY_CYCLE` / `UNKNOWN_DEPENDENCY` / `SCHEDULE_CYCLE` | `depends_on` 引用错误或冲突串行成环 | 修正任务依赖或调整登记顺序后重跑 `preflight` |
| `preflight` 出现 `NO_PARALLELISM` / `SHARED_RESOURCE_ALL` / `CHAINED_DEPENDENCIES` | 任务被依赖或共享令牌串行化 | 拆分独立 worktree/分支令牌、去掉非真实依赖；确属串行才继续 |
| 子代理调用被中断/aborted | 平台中断，不能确认是否仍在运行 | 先查 `in_progress` 任务、`reports/` 与已有子会话/后台结果，确认未运行后再重派 |
| 脚本失败返回非 0 | 参数、schema 或 git 状态校验失败 | 读取 stdout JSON 的 `error.code`/`error.message`，修复后重跑，禁止静默退回手写台账 |

## 参考

- 冲突判定、滚动调度、简报/回报与上下文规则：[references/conflict-and-batches.md](references/conflict-and-batches.md)
- 脚本用法、JSON 契约与 `ledger.json` schema：[references/scripts.md](references/scripts.md)
