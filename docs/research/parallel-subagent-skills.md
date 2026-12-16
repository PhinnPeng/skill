# 并行子代理编排技能与框架调研

> 调研日期：2026-12-16（UTC）。对象：`~/.config/opencode/commands/subagents.md`（主代理调度、独立并行上限 5、有依赖串行、子代理只回状态）的优化参考。
> 方法：优先读取 GitHub 原始文件 / 官方文档页面；仓库星标与 pushed/updated 时间来自 2026-12-16 GitHub API 快照。GitHub 网页正文多数通过 `raw.githubusercontent.com` 与 API 获取，少数页面用搜索摘要或镜像补齐并在文中注明。本机 `opencode --version` 为 `v2.5.0`。

## 1. 结论速览

1. **最接近“任务图 + 就绪前沿（frontier）+ 工作树并发”的现成实践是 `mattpocock/skills` 的 `implement-spec`**：把 ticket 当任务图、只派发“阻塞边已清空”的 ticket，每个实现者独立 worktree/分支，完成后由 merger 子代理合入 integration branch，再解锁新前沿。它也明确承认“worktree 不消除冲突，只把冲突推迟到合并时”。
2. **`obra/superpowers` 把并行分得很清**：`dispatching-parallel-agents` 只用于“2+ 个无共享状态、无顺序依赖的问题域”，多条 dispatch 写在同一条回复里才并行；而 `subagent-driven-development`（SDD）明确要求 **实现类子代理绝不并行**，并在派发前做冲突预检表、任务简报、报告文件、状态枚举、修复轮与台账。
3. **第一方文档正在把并发变成原生能力**：Claude Code 有 subagents（默认后台）、agent teams（共享任务列表 + 依赖解锁 + 文件锁认领）、dynamic workflows（脚本 `parallel()`/`pipeline()`）；OpenCode V2 的 `subagent` 工具默认后台并回传 `sessionID`，另提供 Code Mode `execute` 组合并行工具调用与 worktree 工具。
4. **冲突规避的共识是“单文件单写者 + 显式写入范围 + 依赖图/前沿 + 合并前再集成”**，worktree 只是隔离手段而不是冲突消除手段；数据库/端口/lockfile/共享配置/测试库等“非文件资源”需要单独声明（CCPM 的数据库分支、共享文件协调规则是代表）。
5. **与本命令相比，最主要的缺口**是：没有“冲突预检与写入范围声明”、没有“按波次验收后再解锁下一波”的屏障、没有“集成/合并子代理与隔离工作区”步骤、没有“调度台账/恢复记录”，也没有“worker 不得再派发子代理”的契约。

## 2. 现状基线（本地命令）

来源：`~/.config/opencode/commands/subagents.md`（2026-12-16 读取）。

- 主代理是调度者，负责规划、拆解、派发、验收、汇总；实质执行交子代理；允许轻量写（临时文件、缓存、日志、调度记录、辅助脚本），交付物修改交子代理。
- 多代理：简单任务一个子代理；独立任务并行，上限 5；有依赖串行，超 5 分批；一个子代理一轮一个可验收交付物；只执行一次，补做/重做换新子代理。
- 派发：给足文件、约定、验收标准、输入/输出位置；子代理只回状态、产物位置、验证结果，产物落文件。
- 验收与失败：按预设标准核对；不符则换新子代理重派一次，附失败原因与补充验收条件；仍失败标阻塞上报，不静默丢弃。
- 消歧：`subagent: false` 只表示本命令不由子代理执行，不表示禁用子代理。

## 3. obra/superpowers

仓库：<https://github.com/obra/superpowers>（GitHub API，2026-12-16：**338,973 stars**，pushed `2026-12-15T23:21:03Z`，默认分支 `main`）。

### 3.1 `dispatching-parallel-agents`

原始文件：<https://github.com/obra/superpowers/blob/main/skills/dispatching-parallel-agents/SKILL.md>

- frontmatter：`name: dispatching-parallel-agents`；`description: Use when facing 2+ independent tasks that can be worked on without shared state or sequential dependencies`。
- 核心原则原文：`**Core principle:** Dispatch one agent per independent problem domain. Let them work concurrently.`
- 适用：3+ 个不同根因的失败测试文件、多个独立损坏的子系统、每个问题不需其他问题上下文、调查之间无共享状态。
- 不适用（原文要点）：失败相关（修一个可能修好其他）；需要理解完整系统状态；探索性调试；**共享状态（`Agents would interfere (editing same files, using same resources)`）**。
- 并行方式原文：`Issue all three subagent dispatches in the same response — they run in parallel`；`Multiple dispatch calls in one response = parallel execution. One per response = sequential.`
- 每个代理提示词要求：聚焦（一个清晰问题域）、自包含（所需上下文都给它，不继承会话历史）、明确约束（如“不要改生产代码”）、明确输出（`Return: Summary of what you found and what you fixed.`）。
- 代理返回后：读每份摘要；检查是否改了同一处代码（`Check for conflicts - Did agents edit same code?`）；跑全量测试；抽查（代理可能犯系统性错误）。

### 3.2 `subagent-driven-development`（SDD）

原始文件：<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md>

- 定位：`Execute plan by dispatching a fresh implementer subagent per task, a task review (spec compliance + code quality) after each, and a broad whole-branch review at the end.`
- 子代理隔离上下文的价值：`They should never inherit your session's context or history — you construct exactly what they need. This also preserves your own context for coordination work.`
- **并行规则原文**：`Never dispatch multiple implementation subagents in parallel (conflicts).`（即 SDD 自身是串行实现流）。
- 派发前冲突预检（<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/preflight.md>）：在派发 Task 1 前扫描一次计划，输出一张表而不是一句“没问题”。对**每一对共享文件或接口的任务**写一行（两任务、产出/消费关系、发现）；对每个任务再写一行（自身文本是否自洽）。把表写入 ledger，先裁决所有冲突再开始执行。
- 分支守卫（<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/branch-guard.md>）：首次编辑前先建分支；在 `main`/`master` 上不得直接实现；先跑 `git branch --show-current`。
- 工作区/台账：每个计划有独立 git-ignored 工作区（`<repo-root>/.superpowers/sdd/`），存 ledger、brief、report、review package；ledger `progress.md` 是压缩后的恢复地图，`trust the ledger and git log over your own recollection`。
- 任务简报与报告文件（SKILL.md 与 `implementer-prompt.md`）：派发时给 brief 路径（“read this first — it is your requirements, with the exact values to use verbatim”）、前序接口与决策、歧义裁决、报告文件路径与报告契约；`Never make a subagent read the whole plan file.` 不粘贴累积历史摘要。
- 报告契约（<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/implementer-prompt.md>）：完整报告写文件；只回 15 行以内的短契约：`Status: DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT`、创建的 commit、单行测试摘要、concerns、报告文件路径。
- worker 不得派发子代理：`You Do Not Dispatch Subagents`，包括不得自己派 reviewer；`Review is the controller's job`。
- 模型选择：按任务复杂度用“够用的最便宜模型”；派发时必须显式指定模型（不写会继承会话最贵模型）；常规/审查有最低档位；机械转写可用最便宜档。
- 小批量合并（<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/batching.md>）：多个同形态小改（同一行修复/常量变更/字段添加）不要一任务一派，合成一个 dispatch 给一个子代理，按一个 diff 审查。
- 报告非 DONE 的处理（<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/handling-reports.md>）：`DONE_WITH_CONCERNS` 先读 concerns，正确性/范围问题先解决再审查；`NEEDS_CONTEXT` 补缺上下文并重派；`BLOCKED` 区分上下文问题/需更强推理/任务过大/计划本身有误，分别处理；`Never ignore an escalation or force the same model to retry without changes.`
- 修复循环（<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/fix-loop.md>）：每任务最多 5 轮修复；第 1–3 轮 **resume 原实现者**（上下文完整），第 4–5 轮换新实现者并升一档模型；每轮“一次修复派发 + 一次限定范围再审查”；Minor 记入 ledger 延后，不进入循环；第 5 轮后由控制者裁决（park / ruling / 最小修复）并写入 ledger；`Never fix findings yourself in the controller session`；`a silent discard is forbidden`。
- 等待子代理（SKILL.md）：不短超时轮询、不无限静默等待；有本地工作就继续做，真正空闲时分段等待（5–10 分钟）并核对 live children。

### 3.3 `using-git-worktrees`

原始文件：<https://github.com/obra/superpowers/blob/main/skills/using-git-worktrees/SKILL.md>

- 核心原则：`Detect existing isolation first. Then use native tools. Then fall back to git. Never fight the harness.`
- Step 0 检测是否已在 linked worktree（`GIT_DIR != GIT_COMMON` 且非 submodule），已隔离则不重复创建。
- Step 1a 优先原生 worktree 工具（如 `EnterWorktree`、`/worktree`、`--worktree`）；无原生工具才 `git worktree add "$worktree_path" -b "$BRANCH_NAME"`。
- 项目内目录默认 `.worktrees/`，创建前必须 `git check-ignore -q "<dir>/"`；未忽略则加 `.gitignore` 并提交。
- 创建后装依赖、跑基线测试；基线失败要报告并由用户决定是否继续。

## 4. mattpocock/skills

仓库：<https://github.com/mattpocock/skills>（GitHub API，2026-12-16：**349,093 stars**，pushed `2026-12-16T08:07:36Z`）。

### 4.1 `chief-of-staff` 现状：已更名为 `ea`，且仍在 `in-progress`

- 当前 `main` 的技能树里没有 `chief-of-staff` 目录；`skills/in-progress/ea/SKILL.md` 是更名后的版本。变更说明原文（<https://github.com/mattpocock/skills/blob/main/.changeset/rename-chief-of-staff-to-ea.md>）：`Rename the in-progress chief-of-staff skill to ea... Delegating to subagents is how it keeps that context clear. Its Delegate, Remember and After friction sections are unchanged. Invoke it as /ea.`
- `ea` 原始文件（<https://github.com/mattpocock/skills/blob/main/skills/in-progress/ea/SKILL.md>）：`You are the user's EA... you keep it clear by delegating to subagents, and you remember what you learn in a wiki`。
  - Delegate：每个任务交给一个**后台、全新上下文窗口**的子代理；主会话保留给用户与 wiki；用 **context pointers**（wiki 页、研究笔记、commit、issue、文件）而不是重打材料；补上目标、已排除项、范围；子代理回报后主会话转述结果（先结论和需用户决定的事）。
  - 记忆：wiki 由 `index.md` + 每主题一页组成，经 Ingest / Query / Lint 维护；历史记录写法，每条声明带日期或 commit。
  - 变更摘要（<https://github.com/mattpocock/skills/blob/main/.changeset/chief-of-staff-delegate-remember.md>）：`delegate every task to a fresh subagent briefed with context pointers, relaying each result in 2 to 4 lines, and remember what it learned in the dated, commit-cited wiki`。
- 仓库对“子代理递归”的明确立场（<https://github.com/mattpocock/skills/blob/main/.out-of-scope/subagent-recursion.md>）：技能不添加“子代理不得递归调用技能/派生嵌套代理”的守卫；`The harness should be responsible for stopping infinite subagent loops, not skills.` 理由：技能文字只覆盖单个技能、消耗 token，且依赖模型遵守。
- 变更日志另提到：会派发子代理的技能（`implement-spec`、`code-review`、`codebase-design`、`improve-codebase-architecture`、`wayfinder`、`research`、`grilling`、`chief-of-staff`）现在都要求每个子代理以 **fresh context window** 启动，而不是 fork 当前对话（某些 harness 默认 fork 会丢掉干净上下文）。来源：<https://github.com/mattpocock/skills/blob/main/CHANGELOG.md>（PR #1341）。

### 4.2 `implement-spec`：任务图 + 就绪前沿 + worktree + 集成分支（最贴近本命令目标）

原始文件：<https://github.com/mattpocock/skills/blob/main/skills/engineering/implement-spec/SKILL.md>；说明文档：<https://github.com/mattpocock/skills/blob/main/docs/engineering/implement-spec.md>。

- 原文：`The tickets are not a list of steps. They are a task graph with blocking relationships between them. This means there is always a frontier of tickets which are ready to be grabbed.`
- 原文：`Implementer subagents should be run in the background where possible for maximum concurrency.`
- 流程（SKILL.md）：
  1. 读 spec 与 tickets，理解任务图。
  2. 可选先用 exploration subagent 做探索，把 markdown 笔记保存到仓库外、所有后续子代理可读的目录。
  3. 创建 integration branch。
  4. 每个 ticket 用一个全新 implementer subagent，**各自在自己的 worktree 和分支上**：开工前确认 worktree 基于 integration branch，不对则 reset；用 `tdd` 建 ticket；**报告完成前把 integration branch 的 tip 合入自己的分支**。
  5. 实现者完成后，由一个 **merger subagent** 把其工作合入 integration branch。
  6. 若 frontier 有变化，再启动更多 implementer 处理新解除阻塞的 ticket。
  7. 全部完成后在 integration branch 上跑 `code-review`，所有问题交给单个全新 implementer 修复。
  8. 处理 PR / ticket 关闭并汇报；9. 清理所有 implementer worktree。
- 文档补充（docs/engineering/implement-spec.md）：
  - `Blocking edges decide what can start, so at any moment there is a frontier of tickets whose blockers have all landed, and every ticket on the frontier runs at once.`
  - 前置条件包括：带 blocking edges 的 tickets；**harness 能在后台跑子代理并为每个子代理提供 git worktree**；没有边时图是平的、所有 ticket 同时开始。
  - 合并设计目标：`Merges into the integration branch are fast-forwards, not conflict resolutions.`
  - 通信：实现者通过 context pointers（spec、ticket、共享探索笔记、早先 commit）与调度者交流，避免粘贴摘要。
  - **冲突现实**（Common questions 原文要点）：`Worktrees don't remove collisions; they postpone them to merge time.` 阻塞边是从 ticket 文字猜的“会碰哪些文件”；两个“代码库不同部分”的 ticket 仍可能共享 message catalogue、config registry 或类型；实现者只看自己的 ticket 和共享笔记，看不到别人在跑的工作。两个前沿 ticket 碰同一共享文件时：要么在两者间加阻塞边串行，要么在探索笔记里固定每个 ticket 新增的确切命名。
  - 已知坑：GitHub 的 blocked-by 计数只在 blocker close 时下降，而 ticket 常在 PR 合并时才 close；中段应自己跟踪“哪些 ticket 已合入 integration branch”来算 frontier。
  - harness 限制：在不支持后台子代理 + 每代理 worktree 的 harness 上，它只是更慢的 `implement`。
  - 验证：worktree 只有 git 跟踪的内容，依赖 gitignored fixture、本地数据库或凭证的测试可能在 worktree 里静默跳过；应告知调度者在主 checkout 跑这类验证。

### 4.3 `to-tickets` 与 `wayfinder` 的依赖/前沿设计

- `to-tickets`（<https://github.com/mattpocock/skills/blob/main/docs/engineering/to-tickets.md>）：
  - 每张 ticket 声明 **blocking edges**；垂直切片（tracer bullet）使 ticket 可独立验证且“拥有它验收的一切”；横向按层切片被指出会导致大量返工。
  - 本地 markdown 跟踪器曾因单文件 `tickets.md` 被并行代理同时写而出现竞态，现改为 `.scratch/<feature-slug>/issues/<NN>-<slug>.md` 每票一文件、按依赖顺序命名。
  - 宽重构用 expand–contract：先并行加新形态（Expand），再按 blast radius 分批迁移（Migrate，每批被 Expand 阻塞），最后 Contract 删除旧形态；必要时共享 integration branch 并全部阻塞一个最终集成验证 ticket。
  - 明确 `The skill stops at the artifact, and there is no auto-dispatch mode.` 派发由人/上层完成。
- `wayfinder`（<https://github.com/mattpocock/skills/blob/main/docs/engineering/wayfinder.md>）：
  - **frontier** = 开放的、未被阻塞且未被认领的 ticket；会话先 assign 给自己作为 claim，其他并发会话就会跳过。
  - `research` 类型 ticket 由 `/research` 子代理在 `research/<name>` 分支上并行跑掉，是“一 ticket 一会话”的唯一例外。
  - 对并行持谨慎态度：`blocking edges make parallel work safe on paper. In practice, one ticket at a time is the safer default.` 如果并行，先自己复核依赖图。

## 5. Anthropic 官方与 Claude Code 文档

### 5.1 工程文章：orchestrator-worker 与并行化模式

- `Building effective agents`（2024-12-19，<https://www.anthropic.com/engineering/building-effective-agents>）：
  - 区分 workflow（预定义代码路径编排）与 agent（模型动态决定流程与工具）。
  - **Parallelization** 两种变体：`Sectioning: Breaking a task into independent subtasks run in parallel.` 与 `Voting: Running the same task multiple times to get diverse outputs.` 适用：子任务可并行提速，或需多视角/多次尝试提高置信度；复杂多考量任务中“每个考量由单独 LLM 调用处理”通常更好。
  - **Orchestrator-workers**：中心 LLM 动态拆解、委派 worker 并综合结果；适合无法预知子任务数量和形态的复杂任务（如多文件代码修改、多来源检索）。与 parallelization 的关键差别是“子任务不预先定义，而由 orchestrator 按具体输入决定”。
  - 页面顶部有 2026 年提示：工具生态已变，当前做法见 Managed Agents 文档（本报告不展开）。
- `How we built our multi-agent research system`（2025-06-13，<https://www.anthropic.com/research/multi-agent-research-system>）：
  - 架构：lead agent 规划并把计划存入 Memory（防 20 万 token 截断丢失），派生并行子代理探索不同方面，最后由 CitationAgent 处理引用。
  - 权衡原文要点：多代理系统消耗约 **15×** chat 的 token（agent 约 4×）；`some domains that require all agents to share the same context or involve many dependencies between agents are not a good fit`；`most coding tasks involve fewer truly parallelizable tasks than research, and LLM agents are not yet great at coordinating and delegating to other agents in real time`。适合高度可并行、信息超单上下文、需大量复杂工具的场景。
  - 教会 orchestrator 委派：每个子代理需要 `an objective, an output format, guidance on the tools and sources to use, and clear task boundaries`；指令过简会导致重复工作（文中例子：一个子代理查 2021 汽车芯片危机，另两个重复查 2025 供应链）。
  - 按查询复杂度缩放投入：简单事实 1 个 agent + 3–10 次工具调用；直接比较 2–4 个子代理 × 10–15 次调用；复杂研究 >10 个子代理且职责清晰划分。
  - 并行工具调用：lead agent 并行起 3–5 个子代理，子代理内部再并行 3+ 工具；复杂查询研究时间最多降 90%。
  - 早期故障：简单查询派生 50 个子代理、无尽搜索不存在的来源、过多更新互相干扰；因此需要显式护栏与 effort 规则。
  - 同步执行瓶颈：lead 同步等待每组子代理完成，简化协调但造成阻塞；异步可增加并行，但带来结果协调、状态一致性、错误传播挑战。
  - 子代理产物落文件系统：`Subagent output to a filesystem to minimize the 'game of telephone'`，子代理把成果写入外部系统，只回传轻量引用给协调者，减少 token 开销与信息失真。

### 5.2 Claude Code `Run agents in parallel` 总览

来源：<https://code.claude.com/docs/en/agents>

- 列出五种并行工作方式：`subagents`、`agent view`（`claude agents` 后台会话屏，research preview）、`agent teams`（实验性、默认关闭）、`dynamic workflows`、`projects`。
- 选择维度：谁协调工作；worker 是否需要互相通信；**任务是否触碰同一批文件**。原文：`Isolate the work with worktrees. Subagents and sessions you run yourself can each use a separate worktree. Agent teams don't isolate teammates in worktrees, so partition the work so each teammate owns a different set of files.`
- 另提到 `/batch` 是一个 skill：把大改动拆给 5–30 个 worktree 隔离的子代理，是“subagents + worktrees 的打包用法”。
- 成本提醒：同时跑多个会话或子代理会成倍消耗 token。

### 5.3 Claude Code subagents 文档

来源：<https://code.claude.com/docs/en/sub-agents>

- 定义与价值：子代理有独立上下文窗口、自定义系统提示、特定工具访问和权限规则，只把摘要回主会话；保留主上下文、强制工具约束、复用配置、专用化、用便宜模型控成本。描述字段占上下文，非内置子代理描述合计超 15,000 token 启动时会警告。
- 工具命名：v2.1.63 起 `Task` 工具更名为 `Agent`；旧 `Task(...)` 引用仍作别名工作。
- 并行研究与链式：文档 Common patterns 给出“为独立调查并行派生多个子代理”（`Research the authentication, database, and API modules in parallel using separate subagents`），各子代理独立探索后由 Claude 综合；同时警告大量子代理回传详细结果会占主上下文。另给“Chain subagents”（顺序委派、前一个结果传给后一个）。
- 前后台：
  - 前台阻塞主对话直到完成；后台并发运行，主对话可继续，权限提示会浮到主会话。
  - 默认（未配置时）：主对话派生的非 `web-fetch` 子代理**在后台启动**。
  - 后台子代理可用内置工具集比前台小；结果以完成通知形式在后续回合到达；支持 `/tasks` 查看或停止。
- 嵌套深度：
  - 默认子代理可再派生，最深到主对话下 **3 层**；到上限时 Claude Code 从子代理工具列表移除 `Agent`（fork 除外，fork 保留但调用返回错误）。
  - 环境变量 `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` 可改层数（设为 `1` 关闭嵌套）。
  - 嵌套子代理适合“被委派任务本身还要并行拆子任务”的情况（如 reviewer 给每个 finding 派 verifier）。
- 并发上限：
  - 默认至少可同时跑 **20** 个子代理；超限时 `Agent` 调用失败并报 `Concurrent subagent limit reached`，提示 Claude 不要重试；有子代理结束降到上限下后可再派生。
  - `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` 可改为任意正整数（v2.1.217+）；ultracode 会话不受限。
- 隔离：subagent frontmatter 支持 `isolation: worktree`，让子代理在临时 git worktree 中运行，得到隔离的仓库副本；默认从默认分支而非父会话 HEAD 分叉。
- 其他可借鉴控制项：`tools` / `disallowedTools`、`model`、`maxTurns`、`permissionMode`、`skills`、`mcpServers`、`background`、`effort` 等。

### 5.4 Claude Code agent teams 文档

来源：<https://code.claude.com/docs/en/agent-teams>

- 状态：实验性、默认关闭，需 `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`。一个 lead 会话协调多个独立 Claude Code 实例（teammates），共享任务列表与邮箱（mailbox，JSON 文件），teammates 可直接互发消息。
- 适用：并行探索价值高的任务——研究/评审、各自拥有独立模块的新功能、竞争性假设调试、跨层协调（前端/后端/测试各归一名 teammate）。
- 不适用（原文要点）：顺序任务、**同文件编辑**、依赖多的任务，用单会话或 subagents 更有效；agent teams 不自动用 worktree 隔离 teammate，因此 `Avoid file conflicts`: `Two teammates editing the same file leads to overwrites. Break the work so each teammate owns a different set of files.`
- 任务列表与依赖：任务状态 pending / in progress / completed；任务可依赖其他任务，未完成前显示 blocked；`Teammates don't self-claim a blocked task`（但 lead/user 仍可指派）；`Claude Code manages task dependencies automatically: when a teammate completes a task that other tasks depend on, it unblocks the dependent tasks`。
- 认领锁：`Task claiming uses file locking to prevent race conditions when multiple teammates try to claim the same task simultaneously.`（即文件锁用于“认领任务”，不是文件写锁）。
- 质量门禁 hooks：`TeammateIdle`、`TaskCreated`、`TaskCompleted` 可退出码 2 阻止并回传反馈。
- 规模建议：没有硬上限，但 token 随 teammate 线性增长、协调开销与冲突风险上升；`Start with 3-5 teammates for most workflows`；有 15 个独立任务时 3 个 teammate 是好起点；每 teammate 5–6 个任务保持产出且便于重分配；小/大任务都不好，合适粒度是“自包含、有清晰交付物（函数、测试文件、评审）”。
- 步骤：建议先做研究/评审类边界清晰、不写代码的任务，再上并行实现；lead 要等 teammates 完成，不要自己抢着实现；持续监控与纠偏。

### 5.5 Claude Code dynamic workflows（脚本化编排）

来源：<https://code.claude.com/docs/en/workflows>

- 定义：Claude 写的 JavaScript 脚本，运行时在后台执行，协调大量子代理；中间结果放脚本变量而不是 Claude 上下文；可复用、可恢复（resume 已完成的 agent 返回保存结果）。
- 原语：`agent()` 派生一个子代理；`pipeline()` 对列表逐项跑；`parallel()` 同时跑一组并等待全部；`phase()` 分组；`args` 传参。可给 `agent()` 传 `schema` 要求 JSON 输出。
- 与 subagents/skills/agent teams 对比表：subagents 是 Claude 每回合决定下一步、结果进上下文；workflows 是脚本持有循环/分支/中间结果，规模达每次几十到数百个 agent，可重放。
- 默认并发上限 **16**（`CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS` 可设 1–256，v2.1.269+），单次 `parallel()`/`pipeline()` 最多 4,096 项，每次运行最多 1,000 次 `agent()` 调用；fan-out 时同前缀缓存预热默认错峰最多 5 秒。
- 迁移示例明确要求“每个文件在隔离副本中改，避免编辑冲突”（页面 Example workflow prompts：`Migrate many files in parallel`）。
- 注意：workflows 仍有权限、成本与 Large workflow 警告；不替代主工作流对结果的语义验收。

## 6. OpenCode 官方文档与行为

> 以下以 opencode.ai V2 文档为准（本机 `opencode --version` 为 `v2.5.0`，2026-12-16）。

### 6.1 `subagent` 工具（V2 名称不是 `task`）

来源：<https://opencode.ai/docs/tools/>（Automation → Subagent）

- 原文：`subagent starts a child session with a configured subagent. Supply the agent ID, a short description, and a complete prompt.`
- 原文：`Subagents always run in the background. The call returns immediately with a sessionID, and the parent receives a <subagent> message when the child goes idle, and again after each later round of work, so it can keep working or end its turn without waiting.` 传回 `sessionID` 可继续同一子会话；对运行中的子会话追加会合入当前运行；`Only subagent-mode agents can be used, and the default nesting depth is one.`
- 权限：`subagent` 动作以所选 agent ID 为 resource。
- 并行调用：同一页 `Execute`（Code Mode）说明——`execute` 运行 JavaScript 组合工具目录调用，`It is useful for parallel independent calls`；可在一次 `execute` 里 `Promise.all` 之类并发调多个 `subagent`（文档给出的示例是并行读两个文件，机制同样适用于工具目录中的子代理调用）。
- 工作树工具：同一页 Worktrees 小节，`opencode` Code Mode 命名空间提供 `worktree_create({name})`、`worktree_list`、`worktree_remove`；创建位置由项目 `worktree.directory` 配置决定（见 <https://opencode.ai/docs/config/> 的 Worktrees 节，默认在服务数据目录 `worktree/<项目ID前6位>` 下，可配项目内目录如 `.lane/trees`）。

### 6.2 `subagent_depth` 与嵌套

来源：<https://opencode.ai/docs/config/>（Experimental → Subagent depth）

- 原文：`subagent_depth sets how deeply subagents can start their own subagents. Defaults to 2, so a subagent can start its own subagents, but those cannot start any more. The built-in general subagent can start subagents up to this limit, but explore can't.` 配置示例：`"experimental": { "todo": true, "subagent_depth": 2, ... }`。
- **文档口径不一致（需注意）**：
  - tools 页说 `the default nesting depth is one`；
  - config 页说默认 `2`（子代理还能再派生，孙代理不能再派生）；
  - agents 页内置表说 `general`：`Handles research and multi-step work with broad tool access, but cannot launch more subagents.`，与 config 页“general 可派生到该上限、explore 不能”冲突。
  - 以上均摘自 2026-12-16 官方页面；本报告不替官方裁决，建议以本机实测/`opencode.json` 的 `experimental.subagent_depth` 为准，不要依赖文档单句。
- 社区佐证：issue #59826（2026-10-28 创建、2026-11-19 关闭）标题 `docs/config: subagent_depth defaults to 1 and is undocumented, so subagents can't delegate`，正文称 2.1.4 中 `experimental.subagent_depth` 默认 1、子代理再派生报 `Subagent depth limit reached (1)`，设 `experimental.subagent_depth: 3` 可修复。<https://github.com/anomalyco/opencode/issues/59826>

### 6.3 权限与 agents 页面

来源：<https://opencode.ai/docs/agents/>

- 模式：`primary` 主编排；`subagent` 仅作为子代理；`all` 两者皆可。`Subagents run with fresh context in their own child sessions. They always run in the background: the parent receives a report when a child goes idle, and again after each later round of work.` 父代理的 `subagent` 权限规则决定可派生哪些 agent，子代理使用自己配置的权限。
- 例：`{ "action": "subagent", "resource": "*", "effect": "deny" }` + 指定 `reviewer` allow，即可限制可派发的子代理白名单（这是用权限层限制“worker 不能乱派”的可行机制）。
- 内置：`build`/`plan` 为 primary；`general`、`explore` 为 subagent；`general` 描述为 broad tool access、不能再派子代理（与 config 页冲突，见上）。

### 6.4 后台默认与历史 `task` 工具

- Changelog v2.3.0（2026-11-13，<https://opencode.ai/changelog/v2.3.0>）：`Background Subagents by Default`——`Subagents now return immediately, continue in the background, and report back whenever they become idle. You can keep working in the parent session while multiple subagents run concurrently.`（PR #63382：<https://github.com/anomalyco/opencode/pull/63382>）。同一版本还修了子代理 idle 但自身后台任务仍在跑时向父代理报告“仍在运行”的问题（PR #63675）。
- 旧 V1 语境下工具名为 `task`，支持 `background=true`；issue #47105（2026-09-03，open）提议增加 `task-parallel` 工具，让模型一次提交 2–5 个独立子任务、并行启动、等全部完成并回一个合并摘要；正文指出“手动在一条消息里发多个 `task` 调用 + 收集通知”容易忘等待/空轮询/重复。该 issue 截至调研时未关闭，不能当成已内置能力。<https://github.com/anomalyco/opencode/issues/47105>
- 对 `subagents.md` 的直接含义：在 V2 下派发多个 `subagent` 调用会立即返回 `sessionID`、子代理后台跑，主代理必须自己维护“批次 → 子代理 sessionID/任务”的映射，用回传消息做验收后再派下一批；上层命令的“并行/串行”需要靠 prompt 纪律与任务拆解来保证，而不是工具会同步阻塞。

## 7. 其他并行编排技能 / 框架

### 7.1 ruvnet/ruflo（原 claude-flow）

- 仓库：<https://github.com/ruvnet/ruflo>（GitHub API，2026-12-16：**84,456 stars**，pushed `2026-12-16T07:25:16Z`；旧的 `ruvnet/claude-flow` 现已指向 ruflo）。
- README 摘要：自称 harness/执行层，提供 100+ 专门代理、协调 swarm、记忆与安全；`Swarm Coordination: Hierarchical, mesh, and adaptive topologies with consensus`；对比“单代理无共享上下文”与“swarms 共享记忆与共识”；`Queen-led hierarchy (Raft, Byzantine, Gossip)`。来源：<https://github.com/ruvnet/ruflo>（README 第 237、426–427 行附近）
- 插件 `ruflo-swarm` 文档（<https://github.com/ruvnet/ruflo/blob/main/plugins/ruflo-swarm/README.md>）：
  - 包含 Agent Teams（`TeamCreate`、`SendMessage`、`Task` 工具集成）、拓扑（hierarchical / mesh / hierarchical-mesh / ring / star / adaptive）、Monitor 流、**Worktree Isolation：每个 agent 在自己的 git worktree 中工作以避免冲突**、Hive-Mind 共识（Byzantine、Raft、Gossip、CRDT、Quorum）与 Anti-Drift。
  - 反漂移默认值：coding swarm 采用 `topology=hierarchical`、`maxAgents=6–8`、`strategy=specialized`、`consensus=raft`、`memory=hybrid`；10+ agent 团队用 `hierarchical-mesh`（queen + peer）。
  - 与 Claude Code 原生工具配合：`Task`（用 `name:` 可寻址 + `run_in_background: true` 并行）、`SendMessage`、共享任务跟踪（`TaskCreate/TaskList/TaskGet/TaskUpdate/TaskOutput/TaskStop`）、`EnterWorktree/ExitWorktree`。
  - 评价：偏重型“swarm 平台/拓扑/共识”，但其 `hierarchical` 默认、`maxAgents 6–8` 与本命令“上限 5 + 调度者”精神一致；本命令没必要引入其全套 MCP/共识机制，可只借鉴“主从拓扑默认 + 角色专用化 + worktree 隔离”。

### 7.2 automazeio/ccpm（Claude Code PM → Agent Skill）

- 仓库：<https://github.com/automazeio/ccpm>（GitHub API，2026-12-16：**8,501 stars**，pushed `2026-11-04T13:13:23Z`；描述：`Project management skill system for Agents that uses GitHub Issues and Git worktrees for parallel agent execution.`）。README 声明 CCPM 现为 Agent Skill，兼容 Claude Code、Codex、OpenCode 等（<https://github.com/automazeio/ccpm>）。
- 任务元数据：`structure.md`（<https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/structure.md>）给每个任务文件 frontmatter：`depends_on: []`、`parallel: true`、`conflicts_with: []`。规则原文：
  - `depends_on lists task numbers that must complete before this task can start.`
  - `parallel: true means the task can run concurrently with others it doesn't conflict with.`
  - `conflicts_with lists tasks that touch the same files — these cannot run in parallel.`
  - `Circular dependencies are an error — check before finalizing.`
  - 大 epic（>10 tasks）先分析依赖，最多 5 个并发 agent，有依赖的任务在前提完成后创建/启动。
- 执行（`execute.md`，<https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/execute.md>）：
  - 先做 `issue-analysis.md`：列 Parallel Streams（每个 Stream 的 Scope、Files、Can Start、Dependencies）、Shared Files、Sequential Requirements、Conflict Risk Assessment。
  - 就绪判定：`Ready: status=open, every depends_on task is closed`；`Blocked` / `In Progress` / `Complete` 以此类推。
  - 并发规则：`Never run two tasks at the same time if one lists the other in conflicts_with, or if either has parallel: false. Queue the second one until the first is closed.`
  - 所有 agent 在同一 epic worktree（`../epic-<name>/`）里并行；每个 agent 只能改自己 stream 的文件；需要改范围外文件时记入 progress 并等待；频繁提交 `Issue #<N>: ...`。
  - 共享文件协调：改共享文件前先 `git status <file>`，如被其他 agent 修改则等待并先 pull；开工前 `git pull --rebase origin epic/<name>`；**冲突从不自动解决**，agent 报告并暂停；共享的 types/config/package.json 由指定单一 stream 负责，其余人在其后 pull。
  - 数据库冲突：worktree 隔离了文件但共享同一数据库，给每个写入 issue 建 Neon 子分支并只把该 agent 的环境变量放 `.env.issue-<N>`，不覆盖共享 `.env`（README 与 execute.md 第 88 行、README“Using CCPM with a database”）。
  - 对“共享工作树并发”的取舍：文件范围严格划分 + 频繁提交 + 共享文件检查/让路 + 冲突人工暂停，适合小规模同 epic 并发；代价是没有文件锁，依赖 agent 守纪律。

### 7.3 wshobson/agents 的 `agent-teams` 插件

- 仓库：<https://github.com/wshobson/agents>（GitHub API，2026-12-16：**43,802 stars**，pushed `2026-12-14T17:34:46Z`；94 个插件、199 agents、186 skills、103 commands，支持 Claude Code、Codex CLI、Cursor、OpenCode、Copilot、Pi 等）。
- `agent-teams` 插件 README：<https://github.com/wshobson/agents/blob/main/plugins/agent-teams/README.md>
  - 定位：用 Claude Code 实验性 Agent Teams 做并行评审、假设驱动调试、协调功能开发、并行研究、安全审计、迁移。
  - 角色：`team-lead`（编排/拆解/合成）、`team-reviewer`、`team-debugger`、`team-implementer`（在严格文件所有权边界内实现）。
  - 命令：`/team-spawn`、`/team-status`、`/team-shutdown`、`/team-review`、`/team-debug`、`/team-feature`、`/team-delegate`。
  - 最佳实践原文要点：功能开发提前用 `--plan-first` 审阅拆解；`File ownership is critical — Never assign the same file to multiple implementers; use interface contracts at boundaries`；团队保持小（`2-4 teammates is optimal`）。
- 技能 `parallel-feature-development`（<https://github.com/wshobson/agents/blob/main/plugins/agent-teams/skills/parallel-feature-development/SKILL.md>）：
  - 文件所有权三种策略：按目录、按模块、按层；适用场景分别说明。集成模式：垂直切片 / 水平层 / 混合。
  - **Cardinal Rule：`One owner per file. No file should be assigned to multiple implementers.`**
  - 共享文件必须改时：指定单一 owner；其他人向 owner 发具体变更请求；owner 顺序应用；或抽出单独 interface 文件供非 owner 导入而不修改。
  - Interface Contracts：`src/types/auth-contract.ts` 由 team-lead 拥有、实现者只读；双方 import 但不修改。共享接口签名变更前必须 broadcast。
  - 分支：单分支（2–3 人小团队，无合并开销但要求严格文件所有权）vs 多分支（4+ 人，隔离更多、有合并开销，共享文件仍可能冲突）。
  - 常见故障：barrel/index/config 自动导入文件被多人改导致冲突——给它们单一 owner 或由 lead 末尾合并；有人等共享代码时先由 lead 抽 contract 文件；分解错了就停止新工作、lead 重新分配文件并广播（承认已写部分沉没成本）。
- 技能 `task-coordination-strategies`（<https://github.com/wshobson/agents/blob/main/plugins/agent-teams/skills/task-coordination-strategies/SKILL.md>）：
  - 依赖图原则：`Minimize chain depth — Prefer wide, shallow graphs over deep chains`；找关键路径；`Use blockedBy sparingly — Only add dependencies that are truly required`；避免环；用 `TaskCreate` + `TaskUpdate(addBlockedBy)` 表达依赖。
  - 任务描述必含：Objective、**Owned Files**（显式列出可修改文件/目录；共享只读标注 `shared — read only, do not modify`）、Requirements、Interface Contracts、Acceptance Criteria、Out of Scope。
  - 负载监控与再平衡（TaskList/TaskUpdate/SendMessage）。

### 7.4 OpenAI Codex 的 subagents 文档

- 官方 URL：<https://learn.chatgpt.com/docs/agent-configuration/subagents>（搜索结果确认标题 `Subagents`，摘要：ChatGPT and Codex can run subagent workflows by spawning specialized agents in parallel and then collecting their results in one response）。本次直接抓取官方页被网络策略拦截，正文通过同文镜像 <https://www.codex-docs.com/en/docs/agent-configuration/subagents> 读取（日期 2026-12-16）；以下条目来自镜像正文，建议以官方页复核。
- 核心规则：
  - 场景：`Split independent investigations between subagents`（例如一个找测试覆盖缺口、一个追踪配置加载），父对话用两者发现决定编辑。
  - 并行且不重叠编辑：`Investigate in parallel without overlapping edits`；`Split independently checkable work`；`Assign directories, questions and expected source paths to each`；`Let one subagent trace validation and another inspect existing tests read-only.`
  - 所有权：`Assign ownership. Give each file one editor. When both findings lead to the same file, collect the independent observations and delegate the combined change to one owner.`
  - 父对话汇总：`Reconcile in the parent conversation`——读引用路径与测试记录，区分已验证事实与假设；在合并后的工作副本上跑相关测试。
  - 同一配置文件有两个提案时，先收集两边提案再交给单一编辑者。
  - 自定义角色：`.codex/agents/`（项目）或 `~/.codex/agents/`（个人），TOML 需 `name`、`description`、`developer_instructions`；角色继承父级权限、模型 provider 与 MCP；角色文件可覆盖 model/reasoning_effort。
  - 并发上限：主配置 `[agents] max_concurrent_threads_per_session = 2`（旧别名 `agents.max_threads`）；只限制打开的子代理线程数，主线程不计入；改后需新会话。
  - 集成写者：`Give a single owner responsibility for integrating changes to the same files.` 示例让第二个 agent 只改 `NOTES.md`，只读 reviewer 只核对 README 证据并回路径。
- 仓库：<https://github.com/openai/codex>（GitHub API，2026-12-16：**138,764 stars**，pushed `2026-12-16T11:49:34Z`）。仓库树中可见 `subagent-start` / `subagent-stop` 钩子 schema 与 `codex-rs/worktree` 模块（GitHub tree 读取），说明子代理生命周期钩子与 worktree 支持已进入实现层。

### 7.5 其他技能 / 市场条目

- **GeiserX/sstack**（<https://github.com/GeiserX/sstack>，GitHub API，2026-12-16：**6 stars**，pushed `2026-12-16T13:00:14Z`，Claude Code + Codex 技能集；旧的 `GeiserX/claude-code-parallel-skills` 已迁移并归档，见 <https://github.com/GeiserX/claude-code-parallel-skills>）：
  - 含并行工作技能：`investigate`、`research`、`review-code`、`tidy-repo`、`test-as-user`、`review-pr`、`implement`（README 表格）。
  - `implement` SKILL（<https://github.com/GeiserX/sstack/blob/main/skills/implement/SKILL.md>）是“独立工作才并行”的清晰短规范：
    - 规模自适应：trivial 直接做或 1 个专家；modest 2–3 agents；normal 4–7；broad/multi-system/high-risk 8–12+；`Orthogonality and independence matter more than reaching a count.`
    - 只并行“不消费另一个工作流未完成输出”的工作；`Launch independent agents concurrently in one dispatch; never permit nested agents.`
    - 每代理显式 pin 模型；执行者用默认模型，独立验证/审查用最强模型。
    - 只在并行工作共享真实表面（schema、API、type、protocol、migration boundary）时定义契约；不为制造并行而造 stub；不稳定共享面在派发前串行解决。
    - 给每个写者：**non-overlapping file ownership**、验收标准与本地上下文、**explicit forbidden paths**、必需聚焦测试、保留已存在脏改动的指示。
    - 所有权会重叠时，把集成点留给主执行者或串行化。
    - 集成串行：重新读每个改动对照验收标准；合并前检测意外文件改动与所有权碰撞；按依赖序处理共享接口/接线/迁移；独立验证者不得批准自己写的改动；验证最多 3 轮后带证据上报。
- **sickn33/agentic-awesome-skills**（原 `antigravity-awesome-skills`；<https://github.com/sickn33/agentic-awesome-skills>，GitHub API，2026-12-16：**51,587 stars**，pushed `2026-12-16T13:17:16Z`；描述 3,823+ skills）中的 `subagent-orchestrator`（<https://github.com/sickn33/antigravity-awesome-skills/blob/main/skills/subagent-orchestrator/SKILL.md>，GitHub 已重定向到新仓库）：
  - 面向 Antigravity 2.0 的配额感知并行协调技能；先产出 **Mission Brief**：目标、agent 总数、配额策略、预期 token 成本；每个 agent 列 ID、Role、Scope（精确文件/URL）、Model、Input、Output、Depends on。
  - Phase 3 上下文隔离：给每个 agent 单独的 Context Packet（Files to read / Files to write / Do NOT read）；不给所有 agent 全代码库。
  - Phase 4 按依赖轮次：无依赖的 Round 1 并行；Round 2 等 Round 1 全部输出再跑；Round 3 集成验证。轮间 3 点抽查：是否越出 scope、import/export 是否与其他输出冲突、是否留占位（TODO）。
  - Phase 5 失败只派单个 repair agent 修具体失败文件，不重跑全 mission；Phase 6 集成检查。
  - 文件末尾 Limitations 自述：`This skill coordinates agent planning; it does not provide a runtime scheduler or enforce quota limits automatically.`、`Partition write ownership, use isolated worktrees when needed, and bind integration checks to the actual combined diff; spot checks alone do not prove correctness.`
- **seshxn/ai-swarm** 的 `skills/subagent-orchestration/SKILL.md`（<https://github.com/seshxn/ai-swarm/blob/main/skills/subagent-orchestration/SKILL.md>，未查星标）：
  - 触发：两个以上 agent 可独立工作、manager 委派 worker、审查循环需有界交接、多输出需聚合。非触发：单 agent 可安全完成、下一步被一个缺失事实阻塞。
  - Required Process：选拓扑 → 定义 agent ownership → 给每个 agent 有界 prompt 与 output schema → `Prevent overlapping write scopes` → 跟踪 in-flight → 带来源聚合 → 审查集成输出。
  - Output Contract（JSON）：`topology`（`parallel-workers|hierarchical-agents|reviewer-loop|swarm`）、每个 agent 的 `role`、`assignment`、`write_scope`、`output_schema`、`aggregation_plan`、`review_plan`。
  - 验证门：`No duplicate ownership`、`Write scopes do not conflict`、保留证据、存在聚合计划；失败路由到 debugger 或 aggregator/human。
- **jeremylongshore/claude-code-plugins-plus-skills** 的 `ORCHESTRATION-PATTERN.md`（<https://github.com/jeremylongshore/claude-code-plugins-plus-skills/blob/main/workspace/lab/ORCHESTRATION-PATTERN.md>）：偏“按阶段串行”的子代理流水线——每阶段独立上下文、严格输入/输出契约（report 文件 + JSON 摘要）、阶段间验证门、失败可从失败阶段恢复；不是并发调度器，但“契约 + 产物文件 + 验证门”可作简报/回报格式参考。
- **技能市场条目**：awesome-skills.com 收录 obra 的 “Parallel Agents” 条目（<https://awesome-skills.com/skills/parallel-agents>，页面标注 “Dispatch and manage concurrent subagent workflows”，并展示约 325,956 GitHub stars 的镜像数据，采集日期 2026-11-25）。该站是第三方目录、星标为镜像快照，仅用于说明“parallel agents skill”在市场中的存在，不应当作第一方数据。

### 7.6 未找到 / 未完全核实

- `mattpocock/skills` 当前 `main` 下**未找到** `chief-of-staff` 目录或独立的“子代理协调”专用 skill；只有已更名的 `in-progress/ea`，以及分散在 `implement-spec`、`wayfinder`、`to-tickets`、`code-review` 等技能中的子代理派发规则。`chief-of-staff` 旧名仅存在于 `.changeset/` 与 `CHANGELOG.md` 历史中。
- Anthropic / Claude Code 官方文档中**未找到**名为 “parallel agents skill” 的独立技能；对应能力由 subagents、agent teams、dynamic workflows、`/batch` skill 与 Agent SDK 的并行子代理调用承载。
- OpenCode 官方 V2 文档中**未找到**名为 `task` 的内置工具或 `task-parallel` 工具；`task` 是旧版/历史 issue 中的称呼，社区 `task-parallel` 仍是 open 的 feature request（#47105）。
- GitHub topic 页 `https://github.com/topics/agent-teams` 本次抓取超时，未完整枚举该 topic 下的高星仓库；相关对象通过搜索、官方文档与已核实仓库覆盖（Claude Code agent teams 官方文档、wshobson `agent-teams` 插件、ruflo `ruflo-swarm`、其它第三方 workspace 如 `777genius/agent-teams-ai` 未逐一核验星标）。
- Codex 官方文档页直接抓取被网络拦截，正文取自同文镜像（见 7.4）；未取得官方中文/英文页原始响应头或版本号。
- 星标、fork、时间均为 2026-12-16 GitHub API 快照，平台数据随时变化。

## 8. 冲突规避机制汇总

| 机制 | 代表实现与关键规则 | 来源 | 适用 / 注意 |
|---|---|---|---|
| 文件/模块所有权划分 | wshobson：`One owner per file`；共享文件指定单一 owner，其他人发变更请求；barrel/index 文件单一 owner 或 lead 末尾合并。Codex：`Give each file one editor`，同文件多提案先收集再交单一编辑者。sstack：每个写者 `non-overlapping file ownership` + `explicit forbidden paths`。 | <https://github.com/wshobson/agents/blob/main/plugins/agent-teams/skills/parallel-feature-development/SKILL.md>；<https://www.codex-docs.com/en/docs/agent-configuration/subagents>；<https://github.com/GeiserX/sstack/blob/main/skills/implement/SKILL.md> | 成本最低，首选；必须把“共享只读 / 禁止路径”写进简报。对跨切面/自动导入文件易失守。 |
| 写入范围声明（任务前置于 frontmatter/分析文件） | CCPM：`conflicts_with` 列“碰同一批文件”的任务；`parallel: true/false`；`execute.md` 要求每个 stream 写 `Files`、`Shared Files`、`Conflict Risk Assessment`；`depends_on` 表达依赖。seshxn：每个 agent 输出 `write_scope` 并做 `Write scopes do not conflict` 验证门。 | <https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/structure.md>；<https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/execute.md>；<https://github.com/seshxn/ai-swarm/blob/main/skills/subagent-orchestration/SKILL.md> | 适合调度者在派发前做显式冲突表；需要先知道文件集合，颗粒度到目录/模块更稳。 |
| 依赖 DAG 分层 / 就绪前沿 | mattpocock：task graph + blocking edges + frontier，阻塞清空立即启动新 ticket，每 ticket 独立 worktree。CCPM：`depends_on` + Ready/Blocked 分类；wshobson：blockedBy/blocks，宽浅图优先、少用不必要边、避免环。Claude Code agent teams：任务有 blocked 状态，依赖完成自动解锁。 | <https://github.com/mattpocock/skills/blob/main/docs/engineering/implement-spec.md>；<https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/execute.md>；<https://github.com/wshobson/agents/blob/main/plugins/agent-teams/skills/task-coordination-strategies/SKILL.md>；<https://code.claude.com/docs/en/agent-teams> | 与资源冲突正交：先按依赖分层，再在同层内按写入范围切分；有依赖不能并发。 |
| git worktree / 分支隔离 | Claude Code subagent frontmatter `isolation: worktree`；OpenCode `worktree_create/list/remove` 与 `worktree.directory`；superpowers `using-git-worktrees` 原生工具优先、`.worktrees/` 必须 gitignored、基线测试；mattpocock implement-spec 每实现者独立 worktree 分支 + 合回 integration branch；ruflo-swarm 每 agent 独立 worktree。 | <https://code.claude.com/docs/en/sub-agents>；<https://opencode.ai/docs/tools/>；<https://github.com/obra/superpowers/blob/main/skills/using-git-worktrees/SKILL.md>；<https://github.com/mattpocock/skills/blob/main/skills/engineering/implement-spec/SKILL.md>；<https://github.com/ruvnet/ruflo/blob/main/plugins/ruflo-swarm/README.md> | 解决“工作区互相覆盖”，但**不消除冲突**：mattpocock FAQ 明确 `Worktrees don't remove collisions; they postpone them to merge time`；需配命名约定 + 合并策略，且注意 gitignored 测试资产在 worktree 缺失。 |
| 合并队列 / 集成分支 / merger 子代理 | mattpocock implement-spec：merger subagent 合入 integration branch；实现者报告前先 merge 集成分支 tip，目标是 fast-forward 而非冲突解决；`implement-spec` 让代码审查只在全部合入后跑一次。superpowers SDD：每任务独立审查 + 最终整分支审查。 | <https://github.com/mattpocock/skills/blob/main/skills/engineering/implement-spec/SKILL.md>；<https://github.com/mattpocock/skills/blob/main/docs/engineering/implement-spec.md>；<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md> | 适合多个独立产物需合成一个交付物；本命令当前没有“集成任务”角色，可加“集成子代理”。 |
| 锁 / 认领（claim）/ 文件锁 | Claude Code agent teams：`Task claiming uses file locking to prevent race conditions when multiple teammates try to claim the same task simultaneously`；wayfinder 用 assignee 作为 claim，使并发会话跳过已认领 ticket；ruflo swarm 有 claims/steal/handoff 机制。 | <https://code.claude.com/docs/en/agent-teams>；<https://github.com/mattpocock/skills/blob/main/docs/engineering/wayfinder.md>；<https://github.com/ruvnet/ruflo/blob/main/plugins/ruflo-swarm/README.md> | 用于“认领任务/避免重复做”，不是写文件互斥锁；本命令若要持久化任务/资源锁，可用调度台账 + 认领字段实现。 |
| 共享非文件资源隔离（DB、端口、lockfile、测试库、构建目录） | CCPM：每个写数据库的 issue 建 Neon 子分支，环境变量放独立 `.env.issue-<N>`，不覆盖共享 `.env`；共享 types/config/package.json 由单一 stream 负责。superpowers：`preflight` 要求列出共享文件或接口对；OpenCode 旧实现讨论/社区常见共享状态包括同 lockfile、端口、dev server、浏览器实例。 | <https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/execute.md>；<https://github.com/automazeio/ccpm/blob/main/README.md>；<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/preflight.md> | 本命令目前只写“有依赖串行”，未把 DB/端口/共享配置列为冲突信号；这是最易踩的隐蔽冲突。 |
| 接口契约 / 预抽共享面 | wshobson：`interface contract` 文件由 team-lead 拥有、实现者只读，签名改动需 broadcast；sstack：只在真实共享表面（schema/API/type/protocol/migration boundary）定义契约，不稳定共享面派发前串行解决；mattpocock：共享文件两边碰时加阻塞边或先在探索笔记固定精确命名。 | <https://github.com/wshobson/agents/blob/main/plugins/agent-teams/skills/parallel-feature-development/SKILL.md>；<https://github.com/GeiserX/sstack/blob/main/skills/implement/SKILL.md>；<https://github.com/mattpocock/skills/blob/main/docs/engineering/implement-spec.md> | 比“全靠 worktree 后合并”更前置，能减少 merge-time 冲突；不要为制造并行而造契约/stub。 |
| 并行前串行/小批量合并 | superpowers `batching.md`：同形态小改合成一个 dispatch，交给一个子代理，按一个 diff 审查；SDD 实现子代理永不同时派多个；sstack：所有权会重叠时把集成点留给主执行者或串行化；Claude Code agent teams 不适用同文件编辑与多依赖任务。 | <https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/batching.md>；<https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md>；<https://github.com/GeiserX/sstack/blob/main/skills/implement/SKILL.md>；<https://code.claude.com/docs/en/agent-teams> | 并行不是越多越好；有冲突/强耦合就串行或合并到同一代理。 |

## 9. 与本命令的差异对比

| 维度 | 本命令 `subagents.md` 现状 | 外部实践要点（来源见上） | 差距 / 评价 |
|---|---|---|---|
| 拆解单位 | “一个子代理一轮一个可完成、验收标准明确的交付物”；给足文件、约定、验收标准、输入/输出位置。 | superpowers：plannotator/brief 文件 + 报告文件 + 短状态契约；任务简报不含累积历史。CCPM / wshobson：任务前置于 frontmatter（`depends_on`/`parallel`/`conflicts_with` 或 Owned Files、Interface Contract、Out of Scope）。 | 方向对，但**缺结构化的写入范围/禁止路径/依赖/共享资源字段**，也没有“任务图/台账”载体。 |
| 冲突判定 | 只按“独立/有依赖”二分；“独立任务并行，上限 5；有依赖串行”。 | superpowers `dispatching-parallel-agents` 把“共享状态（改同一文件、用同一资源）”列为明确禁并行；wshobson `One owner per file`；Codex `Give each file one editor`；CCPM `conflicts_with`；sstack `non-overlapping file ownership` + `explicit forbidden paths`。 | **没有“文件/资源冲突”判定规则**。逻辑上独立但写同一文件、同 lockfile、同端口/DB 的任务会被误判为可并行。 |
| 共享资源 | 未列出 DB、端口、dev server、测试库、构建目录、lockfile、共享配置等。 | CCPM：DB 子分支 + 独立环境变量；共享 types/config/package.json 单一 stream；superpowers preflight 要求输出共享文件/接口对表。 | 明显缺口，建议在“多代理”节显式列出“共享写入状态/独占运行资源”两类冲突信号。 |
| 分层与屏障 | “上限 5，超 5 分批”，未说明批次内是否等全部验收、何时解锁下一批。 | superpowers `dispatching-parallel-agents`：同一响应里发多个 dispatch 才并行；wshobson 依赖图 blockedBy/blocks；CCPM Ready/Blocked + 依赖完成再启；Claude Code agent teams 依赖完成自动解锁；sickn33：Round 1 无依赖并行、Round 2 等 Round 1 全部输出。 | 有“上限 5”但缺“**按就绪前沿分波 + 本波全部验收后才解锁下一波**”的明确屏障；建议写成可执行规则。 |
| 隔离与集成 | 未提 worktree/分支/集成；没有“集成子代理”。 | mattpocock implement-spec：每实现者独立 worktree/分支，merger subagent 入 integration branch，者报告前先合 tip；superpowers worktree 技能；Claude Code `isolation: worktree`；OpenCode worktree 工具。 | 缺隔离与合并路径。**但注意 worktree 只是推迟冲突**，不能替代前三项的写入范围/依赖判定。 |
| worker 再派发 | 只有 `subagent: false` 消歧，没有“worker 不得再派生”的纪律。 | superpowers implementer prompt 明确 `You Do Not Dispatch Subagents`（包括 reviewer）；sstack `never permit nested agents`；mattpocock `.out-of-scope/subagent-recursion.md` 认为应由 harness 限制；OpenCode 有 `experimental.subagent_depth` 与 `subagent` 权限白名单。 | 建议在 worker 简报中写明不得再派发 + 用 OpenCode 权限/深度配置兜底；否则 worker 自派 reviewer/helper 会浪费预算并绕过审查门。 |
| 状态与失败 | 只回状态、产物位置、验证结果；不符换新子代理重派一次，仍失败阻塞上报。 | superpowers：状态枚举 `DONE / DONE_WITH_CONCERNS / BLOCKED / NEEDS_CONTEXT`，`NEEDS_CONTEXT` 补上下文、`BLOCKED` 分类处理，不忽略升级；修复轮 5 次上限 + 第 4–5 轮升级模型 + 熔断裁决写 ledger；禁止主代理自己改交付物。 | 本命令“重派一次、失败上报、不静默丢弃”简洁可保留；可补**状态枚举**与**升级/熔断的分流规则**；“换新子代理”与 superpowers“前 3 轮 resume 原实现者”不同，属有意取舍，但换新时务必附 brief/report 文件路径以免重查。 |
| 上下文/产物交接 | 产物落文件，子代理只回状态、产物位置、验证结果。 | Anthropic：子代理输出写文件系统、只回轻量引用；superpowers：brief/report 文件 + 15 行短契约 + `Never make a subagent read the whole plan file`；mattpocock：context pointers 而非粘贴摘要。 | 方向一致，可强化为**固定简报字段 + 固定回报字段 + 报告写文件**，并限制主上下文里粘贴量。 |
| 台账/恢复 | 提到“调度记录”可轻量写，但没有格式或恢复语义。 | superpowers SDD 计划独立工作区 ledger `progress.md`，压缩后靠 ledger + git log 恢复，防止重派已完成任务；CCPM 有 `execution-status.md` + 每 issue `progress.md`/`stream-X.md`；sickn33 Mission Brief。 | 可把“调度记录”升级为最小台账：任务 ID、状态、依赖、写入范围、owner(sessionID)、产物、验收结果、阻塞原因；这对 OpenCode 后台异步子代理尤其实用。 |
| 模型/成本 | 未规定模型选择。 | superpowers：按复杂度选最便宜够用模型、派发必须显式指定；sstack：执行者默认模型、验证/审查最强模型、每个 agent pin 模型；Anthropic：多代理约 15× token；Claude Code agent teams 3–5 人起步；ruflo maxAgents 6–8。 | 可选增强；至少提醒“显式指定模型”与“并行有 token 成本，不为并行而并行”。 |
| 等待策略 | 未说明等待期间行为。 | superpowers：不轮询短超时等待、有本地工作继续做、真正空闲分段等待并 chase 未回报的 live children；OpenCode V2 子代理默认后台回传消息，父代理可继续工作或结束回合。 | 在 OpenCode V2 默认后台语义下，建议补充“等待期间不空轮询；批次内子代理全部回传并验收才算波次完成”。 |

## 10. 可借鉴到 `subagents.md` 的设计要点

以下按优先级给出 8 条，均可直接落到命令文本中：

1. **先做冲突预检表，再派发**：要求主代理在调度记录里为每个任务写 `ID / 目标 / 依赖(blocked_by) / 写入范围（文件或目录，只读要标注）/ 禁止触碰范围 / 共享资源（端口、DB、lockfile、构建目录等）/ 验收标准与验证命令 / 产物路径`；并为“共享文件或接口的任务对”输出冲突表（参考 superpowers `preflight.md` 的成对表 + CCPM `conflicts_with` + wshobson 任务模板）。**只读同一批文件不冲突；拿不准按冲突处理。**
2. **按“依赖与写入范围”分波，批次屏障执行**：第 N 波 = 前置均已完成且彼此无写入/资源冲突的任务；同波在同一消息/一次 `execute` 中并发派发（OpenCode V2 下即多个 `subagent` 调用），同时运行上限 5（保留）；**本波全部返回并验收后，才解锁下一波**；超 5 拆波。依赖解锁可参考 mattpocock frontier 与 CCPM Ready/Blocked。
3. **写入所有权 + 共享面前置**：在简报中写明“单文件单写者（One owner per file）”；共享文件/barrel/index/类型/配置/迁移链指定唯一 owner；确有并行写入共享面时，先在派发前串行抽出接口契约/固定命名，或把共享面留给主代理/集成子代理统一改（wshobson、sstack、Codex、mattpocock）。
4. **把“共享非文件资源”纳入冲突判定**：同 git 工作区并发写、同 `package.json`/lockfile、同构建产物目录、同数据库迁移链或同一数据库、同端口/ dev server / 浏览器实例 / 容器 / 测试库，均视为冲突，不得并发；必要时用独立 worktree/分支、独立临时目录、独立数据库分支/环境变量做隔离（CCPM 数据库分支；OpenCode worktree 工具；Claude Code isolation: worktree）。
5. **补一个“集成/合并”子代理角色与产物路径**：多个任务产物需要合并或联调时，不在主代理上下文里手工拼；另派集成子代理在已验收产物上串行集成（合前对齐集成分支 tip、优先快进、由主代理验收最终产物与全量测试）。明确 worktree 隔离只是推迟冲突，不能替代写入范围与命名约定（mattpocock implement-spec merger subagent + FAQ）。
6. **模板化简报与回报，长内容落文件**：简报固定含目标/背景路径、输入路径、专属写入范围与禁改范围（“范围外需要改动停下回报，不得擅自修改”）、验收标准与验证命令、产物路径、回报格式；子代理完整报告写文件，只回≤15 行短契约：`DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED` + 改动文件/commit + 单行验证摘要 + 遗留问题 + 报告路径（superpowers implementer-prompt；Anthropic filesystem；mattpocock context pointers；可保留本命令“只回状态、产物位置、验证结果”的简洁精神）。
7. **持久化调度台账 + 明确失败分流**：轻量写调度记录到固定文件（任务 ID、状态、依赖、写入范围、owner/sessionID、产物、验收结果、阻塞原因、已尝试方案）；防上下文压缩/会话重启后重派已完成任务（superpowers ledger + CCPM 进度文件）。失败处理保留“换新子代理重派一次 + 阻塞上报不静默丢弃”，并细化为：`NEEDS_CONTEXT` 补上下文重派；`BLOCKED` 区分任务过大→拆小、需更强模型→升级、计划缺陷→主代理裁决；`DONE_WITH_CONCERNS` 先处理正确性/范围 concerns；如引入重试上限/熔断，全部写入台账。
8. **worker 不派发 + harness 层兜底 + 成本纪律**：在每次简报写明“你不得再派发子代理（包括 reviewer/helper），审查由调度者另派”；OpenCode 侧用 `experimental.subagent_depth`（注意文档口径冲突，按本机实测设最小必要值）与 `subagent` 权限白名单限制 worker 可派生范围（superpowers no-subagent contract；sstack never nested；mattpocock 主张 harness 负责；OpenCode agents 权限）。可选再加“按复杂度显式指定子代理模型”与“并行有 token 成本、不为凑并行而拆任务”（superpowers model selection；Anthropic 15× token；3–5 并发起步）。

## 11. 参考来源清单

**本地基线**
- `~/.config/opencode/commands/subagents.md`（2026-12-16 读取）

**obra/superpowers**（338,973 stars，pushed 2026-12-15）
- <https://github.com/obra/superpowers>
- <https://github.com/obra/superpowers/blob/main/skills/dispatching-parallel-agents/SKILL.md>
- <https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md>
- <https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/preflight.md>
- <https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/batching.md>
- <https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/branch-guard.md>
- <https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/handling-reports.md>
- <https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/references/fix-loop.md>
- <https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/implementer-prompt.md>
- <https://github.com/obra/superpowers/blob/main/skills/using-git-worktrees/SKILL.md>

**mattpocock/skills**（349,093 stars，pushed 2026-12-16）
- <https://github.com/mattpocock/skills>
- <https://github.com/mattpocock/skills/blob/main/skills/in-progress/ea/SKILL.md>
- <https://github.com/mattpocock/skills/blob/main/.changeset/rename-chief-of-staff-to-ea.md>
- <https://github.com/mattpocock/skills/blob/main/.changeset/chief-of-staff-delegate-remember.md>
- <https://github.com/mattpocock/skills/blob/main/.out-of-scope/subagent-recursion.md>
- <https://github.com/mattpocock/skills/blob/main/CHANGELOG.md>
- <https://github.com/mattpocock/skills/blob/main/skills/engineering/implement-spec/SKILL.md>
- <https://github.com/mattpocock/skills/blob/main/docs/engineering/implement-spec.md>
- <https://github.com/mattpocock/skills/blob/main/docs/engineering/to-tickets.md>
- <https://github.com/mattpocock/skills/blob/main/docs/engineering/wayfinder.md>

**Anthropic / Claude Code**
- <https://www.anthropic.com/engineering/building-effective-agents>
- <https://www.anthropic.com/research/multi-agent-research-system>
- <https://code.claude.com/docs/en/agents>
- <https://code.claude.com/docs/en/sub-agents>
- <https://code.claude.com/docs/en/agent-teams>
- <https://code.claude.com/docs/en/workflows>

**OpenCode**（anomalyco/opencode 233,488 stars，pushed 2026-12-16；本机 v2.5.0）
- <https://opencode.ai/docs/agents/>
- <https://opencode.ai/docs/tools/>
- <https://opencode.ai/docs/config/>
- <https://opencode.ai/changelog/v2.3.0>
- <https://github.com/anomalyco/opencode/pull/63382>
- <https://github.com/anomalyco/opencode/issues/47105>
- <https://github.com/anomalyco/opencode/issues/59826>

**其他框架 / 技能**
- <https://github.com/ruvnet/ruflo>（84,456 stars，pushed 2026-12-16）与 <https://github.com/ruvnet/ruflo/blob/main/plugins/ruflo-swarm/README.md>
- <https://github.com/automazeio/ccpm>（8,501 stars，pushed 2026-11-04）；<https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/structure.md>；<https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/execute.md>
- <https://github.com/wshobson/agents>（43,802 stars，pushed 2026-12-14）；<https://github.com/wshobson/agents/blob/main/plugins/agent-teams/README.md>；<https://github.com/wshobson/agents/blob/main/plugins/agent-teams/skills/parallel-feature-development/SKILL.md>；<https://github.com/wshobson/agents/blob/main/plugins/agent-teams/skills/task-coordination-strategies/SKILL.md>
- <https://learn.chatgpt.com/docs/agent-configuration/subagents>（正文镜像：<https://www.codex-docs.com/en/docs/agent-configuration/subagents>）；<https://github.com/openai/codex>（138,764 stars，pushed 2026-12-16）
- <https://github.com/GeiserX/sstack>（6 stars，pushed 2026-12-16）；<https://github.com/GeiserX/sstack/blob/main/skills/implement/SKILL.md>；<https://github.com/GeiserX/claude-code-parallel-skills>（已归档）
- <https://github.com/sickn33/agentic-awesome-skills>（51,587 stars，pushed 2026-12-16）；<https://github.com/sickn33/antigravity-awesome-skills/blob/main/skills/subagent-orchestrator/SKILL.md>
- <https://github.com/seshxn/ai-swarm/blob/main/skills/subagent-orchestration/SKILL.md>
- <https://github.com/jeremylongshore/claude-code-plugins-plus-skills/blob/main/workspace/lab/ORCHESTRATION-PATTERN.md>
- <https://awesome-skills.com/skills/parallel-agents>（第三方技能市场条目，2026-11-25 页面）
