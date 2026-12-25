# 冲突判定、滚动调度与上下文规则

本文件是 `SKILL.md` 的细则参考，只在需要完整判定规则或简报模板时读取。路径均相对任务目录 `<taskDir>`（见同目录 `scripts.md`）。执行者约定：主会话只对话与派单，**编排子代理**负责台账、`preflight`、简报、验收与汇总，worker 按简报执行。

## 1. 任务字段

| 字段（ledger.json） | 含义 |
|------|------|
| `id` | 任务 ID，如 `T1`；同一任务目录内唯一 |
| `goal` | 一句话交付物 |
| `status` | `pending` / `in_progress` / `done` / `done_with_concerns` / `needs_context` / `needs_decision` / `blocked` |
| `depends_on` | 前置任务 ID 数组；后置任务需要前置的产物或结论（只写真实产物依赖） |
| `write_scope` | 允许写的相对路径（文件或目录）；只读任务留空数组 |
| `forbidden` | 禁止触碰的相对路径/模块（共享文件、自动生成文件等） |
| `shared_resources` | 独占共享资源 token，如 `worktree:comment-followup`、`git:worktree`、`manifest:package.json`、`lockfile:pnpm-lock.yaml`、`build:dist`、`port:5173`、`browser`、`db:test`、`migration:orders`、`env:shared` |
| `acceptance` | 可客观核对的验收标准 |
| `verify_commands` | 验证命令数组；至少一项针对改动语言的快速格式/静态检查 |
| `session_id` | 派发后的 worker 会话 ID（字符串或 `null`） |
| `retries` | 重试次数（非负整数） |
| `blocker` | 阻塞原因/失败证据/待用户决策的问题摘要（字符串或 `null`） |
| `artifacts` | 交付物相对路径数组（报告固定为 `reports/<task-id>.md`） |

`needs_decision` 表示等待用户拍板：问题摘要写入 `blocker`；用户答复落盘后由编排子代理把状态恢复为 `pending` 或 `in_progress` 并把 `blocker` 置 `null`。轻量模式不写任务记录，`ledger.json` 保持空骨架。

## 2. 冲突判定

两条任务只有在**彼此无依赖、写入范围不相交、不争用独占资源**时才能并发。出现以下任一项即冲突，必须串行或隔离：

| 类型 | 判定信号 | 例子 |
|------|----------|------|
| 写入范围重叠 | 同一文件；目录有包含关系；通配范围与另一路径相交；同属强耦合模块 | 两个任务都写 `src/auth/*` |
| 共享写入状态 | 同一 git 分支/工作区并发写；同一 `package.json`/lockfile；同一构建产物目录；同一迁移链；同一全局配置；共享环境变量 | 都改 `package.json` 或都加数据库迁移 |
| 独占运行资源 | 同一端口、dev server、浏览器实例、容器、测试库/DB，或测试互相污染 | 都启动 5173 端口或重建同一测试库 |
| 依赖关系 | 后置任务的输入是前置任务的产物或结论 | 先调研选型，再按结论实现 |

补充规则：

- **只读同一批文件不构成冲突**，可以并发。
- 话题相关但写入集合不相交可以并发；拿不准时按冲突处理。
- **单文件单写者**：共享文件、barrel/index、类型/配置/schema、迁移链指定唯一 owner；跨任务接口先串行抽出契约或固定命名，不为并行临时造 stub。
- **冲突预检**：`preflight` 输出并写入 `ledger.json.preflight.conflicts`；每一对冲突的裁决是确定的：已有依赖顺序则按依赖；否则按任务在 `ledger.json` 中的登记顺序（先登记的在前）。想改变串行顺序就调整任务登记顺序或改为依赖。预检由编排子代理运行，冲突裁决不由主会话判断。
- **共享资源 token 规范**：`shared_resources` 必须能唯一标识资源（小写、冒号分隔类别）；同一 token 即冲突。只读资源不要写进去。**禁止给一组本可并行的任务统一挂同一个 worktree 令牌**——同一 worktree 令牌的任务天然串行；要并行就拆到独立 worktree/分支并使用不同 `worktree:<id>` 令牌，验收后集成。
- **隔离升级**：逻辑独立但必须并发改同一仓库时，先约定互斥写入范围；仍无法避免共享状态就用独立 git worktree/分支、临时副本、独立端口/测试库/DB 分支或独立环境变量隔离，验收后由子代理按序合并。**worktree 只隔离工作区、不消除冲突**（只是把冲突推迟到合并时），不能替代写入范围划分与冲突预检。

## 3. 分层、滚动调度与并发上限

- `preflight` 对非 `done` 任务建图：依赖边 + 资源冲突的串行边（每波次 ≤ 5），输出 `batches`、`max_parallel`、`warnings` 并写回 `ledger.json.preflight`。
- `batches` 是**建议波次**，不是屏障：第 N 波 = 前置均已完成、且彼此无冲突的待办任务。`done` 任务视为历史，不再占用资源或阻塞调度。
- **滚动调度**：同时运行上限 **5**（用户另有更低上限时按用户要求）。编排子代理收到任一 worker 结果就验收并更新台账，随即重跑 `preflight`；只要运行中任务数 < 5 且出现新就绪任务，就立即在下一份 `DISPATCH` 工单里补位，不等待其他运行中任务。不要用整批屏障人为串行。
- `preflight.warnings` 的并发提示：
  - `NO_PARALLELISM`：所有非 `done` 任务被串行化（`max_parallel=1`）；
  - `SHARED_RESOURCE_ALL`：所有非 `done` 任务共享同一个 `shared_resources` 令牌；
  - `CHAINED_DEPENDENCIES`：所有非 `done` 任务构成单条依赖链。
  出现提示时优先修正任务设计（拆分独立 worktree/分支令牌、去掉非真实依赖）；确属真实串行才继续。
- **派发链**：编排子代理在 `DISPATCH.tickets` 中列出当前就绪且无冲突的任务；主会话在**同一条消息里并发发起**多个 worker 子代理调用；worker 短契约由主会话原样转交编排子代理。主会话不增删工单、不自行判断冲突。
- 编排子代理不得再派发子代理；worker 也不得再派发子代理（包括 reviewer/helper）。需要集成、审查或返工时，由编排子代理把对应任务作为新的 `DISPATCH` 工单交主会话派发全新 worker。
- 平台差异用通用规则覆盖：只要宿主能发起独立上下文的子代理并取回结果即可；子代理会话续用是可选优化，不支持时靠 `task_dir` 与落盘文件恢复。

## 4. 上下文干净规则

- **主会话**：只做用户对话、派发/回收子代理、原样转交短契约；不读仓库文件或长报告、不跑脚本、不写台账/简报、不验收、不读写 wiki。
- **编排子代理**：使用全新上下文，只通过技能目录规范、`task_dir`、`ledger.json`、简报/报告路径指针与 wiki 索引获得信息；负责拆解、简报、台账、`preflight`、验收与汇总；给主会话只回短契约，不粘贴计划/台账/报告正文。
- **worker**：使用全新上下文，只通过 `briefs/<task-id>.md` 的指针获得完成任务所需的路径、约定与验收标准；完整报告写 `reports/<task-id>.md`，验证输出落 `verify/`，只回短契约。
- 简报用**指针**（文件路径、commit、issue、台账条目），不粘贴大段对话、整份计划或历史摘要。
- 主会话不把长报告整篇读入上下文；编排子代理只在验收需要时定点读取报告或验证输出片段。
- 验收以产物文件、验证命令输出与 git 状态为准，不以子代理自述为准。
- 恢复以磁盘状态为准：标准模式看 `ledger.json` + `preflight`，任何模式都看 `briefs/`、`reports/`、`verify/`、`inputs/` 与 `wiki/`。

## 5. 派发简报（编排子代理写，每个 worker 必带齐）

- 任务 ID、目标与必要背景（只给事实和路径，不替 worker 把调查做完）。
- 输入文件/资料路径与前序约定（指针，不粘历史；简报存 `briefs/<task-id>.md`）。
- 当前任务目录 `<taskDir>` 与产物路径约定。
- **专属写入范围**与禁止触碰范围；声明「发现范围外需要改动时，停下并在回报中说明，不得擅自修改」。
- 声明「**你不得再派发子代理**（包括 reviewer、helper），审查与集成由编排子代理另行派发」。
- 验收标准、验证命令（`verify_commands` 至少一项针对改动语言的快速格式/静态检查，如 `npx prettier@3.9.10 --check <改动文件>` 或仓库 format gate，不能只有目标单测）。
- 产物路径与**短契约**回报（完整报告写 `reports/<task-id>.md`，不贴长文）：

| 回报状态 | 写回 ledger 的 `status` | 处理 |
|----------|------------------------|------|
| `DONE` | `done` | 编排子代理核对产物与验证输出，通过后记入台账并重跑 `preflight` |
| `DONE_WITH_CONCERNS` | `done_with_concerns` | 先读 concerns；涉及正确性/范围问题按未通过处理 |
| `NEEDS_CONTEXT` | `needs_context` | 编排子代理补齐缺失上下文后换新 worker 重派 |
| `NEEDS_DECISION` | `needs_decision` | 问题摘要写入 `blocker`；编排子代理返回 `NEEDS_DECISION` 给主会话问用户；用户答复落盘后恢复并重排 |
| `BLOCKED` | `blocked` | 区分任务过大→拆分、缺信息/需更强模型→补充条件或上报、计划有误→重新裁决；`blocker` 写原因与证据 |

其他状态：标准模式派发前由编排子代理用 `upsert-task` 置 `in_progress`（`session_id: null`），调用返回后补 `session_id`；若 worker 调用被平台中断/aborted，主会话把情况交回编排子代理，由其核对台账 `in_progress` 任务、`reports/` 与已有子会话/后台结果，确认未运行后再决定重派。

- 短契约只回：状态、改动/产物路径、单行验证摘要、遗留问题、完整报告路径；`NEEDS_DECISION` 另附问题/选项/影响/建议。完整报告写文件，不要只回长散文。
- 一个 worker 只执行一次；补做、重做、返工一律换新 worker，并附上台账/简报/报告路径避免重新摸索。

## 6. 验收、集成与失败

- 验收由**编排子代理**执行：核对产物与验证输出，不以 worker 自述为准；验收通过后更新台账并重跑 `preflight`，立即把新就绪任务放进下一份 `DISPATCH` 工单；主会话不参与验收。
- 多个产物需要合并或联调时，编排子代理把集成/联调作为新的任务（写简报并登记/排期）返回 `DISPATCH`，由主会话派发集成 worker 在已验收产物上按序集成（合前对齐目标分支 tip，优先快进）；主会话不改交付物；集成后由编排子代理核对最终产物与全量测试。
- 不符合验收标准时，编排子代理用 `ledger upsert-task` 记录 `retries`/`blocker` 并换新 worker 重派一次，附失败原因与补充验收条件；仍失败标阻塞上报（已尝试方案、产物位置、失败证据、建议），不静默丢弃。
- 每次派发、验收、补位解锁后由编排子代理更新 `ledger.json`；上下文压缩或续跑时以台账 + git 状态恢复，不重派已完成任务。
- 轻量模式（仅单任务、无依赖、无并发需要）：编排子代理只 `init` 建任务目录与忽略规则，跳过 `ledger upsert-task` 与 `preflight`（`ledger.json` 保持空骨架）；写 `briefs/T1.md` → `DISPATCH` → 验收 → 直接 `FINAL`（不强制 `report --out summary.md`）。一旦发现需拆分/第二个任务/并发需要，立即在同一任务目录升级标准模式并补台账与 `preflight`。
- 任务目录落盘约定：任务目录根只允许 `ledger.json` 与可选 `summary.md`；载荷 JSON 放 `inputs/<task-id>[-<purpose>].json`（用户决策用 `inputs/<task-id>-decision.json`）；验证输出放 `verify/<task-id>.log` 或 `verify/final-<scope>.log`；一次性辅助脚本放可选 `scripts/`。默认任务根为 `<项目根>/.agent/<skill>/`（本技能 `.agent/agent-orch/`），worktree 下取该 worktree 根，不落仓库外临时目录；wiki 位于任务根下 `wiki/`。

## 7. 汇报格式

`report` 子命令生成 Markdown 汇总（由编排子代理在标准模式收尾时调用），结构如下：

```markdown
## 调度结果

- 技能：`agent-orch`
- 任务：`comment-unify-followup`（20261221）
- 任务目录：`<taskDir>`
- 状态计数：`pending` 0 · `in_progress` 0 · `done` 2 · `needs_decision` 1 · ...
- 最大并发：`2`（滚动调度，上限 5）

| 批次 | 任务 | 状态 | 依赖 | 报告/产物 | 验证 |
|------|------|------|------|-----------|------|
| 1 | T1 ... | `done` | - | `reports/T1.md` | 通过 |

**冲突预检**：无 / 任务对、类型、裁决

**并发提示**：无 / `NO_PARALLELISM`、`SHARED_RESOURCE_ALL`、`CHAINED_DEPENDENCIES`

**阻塞项**：无 / 任务 ID、原因、已尝试方案、失败证据、建议
```
