# PhinnPeng Skill Library

PhinnPeng 的 Agent Skill 技能库：当前聚焦 **多代理调度**——主工作流保持干净上下文，无冲突的任务并发派发给子代理执行。

## 目录结构

```text
.
├── README.md
├── LICENSE
├── skills/
│   └── subagent-orchestration/     # 主工作流调度：上下文隔离 + 无冲突并发
│       ├── SKILL.md
│       └── agents/openai.yaml
├── commands/
│   └── subagents.md                # OpenCode 自定义命令：/subagents
└── docs/research/
    └── parallel-subagent-skills.md # 同类并行编排技能/框架调研
```

## 技能列表

| 技能 | 用途 | 版本 |
|------|------|------|
| [subagent-orchestration](skills/subagent-orchestration/SKILL.md) | 主工作流作为调度者：拆解任务图，按依赖、写入范围与共享资源判冲突，无冲突任务并发派发（上限 5），冲突或依赖任务串行；子代理新鲜上下文、产物落文件、短契约回报，主上下文只保留调度信息 | 1.2 |

## 两大目标与保障机制

### 1. 主代理上下文干净、无污染

| 机制 | 做法 |
|------|------|
| 只调度 | 主代理只做规划、判冲突、派发、验收、汇总；调查、实现、排查交子代理 |
| 新鲜上下文 | 每个子代理全新上下文，不继承主会话历史，由简报构造其所需信息 |
| 指针式简报 | 简报给文件/事项路径与事实边界（context pointers），不粘贴大段对话或整份计划 |
| 产物落文件 | 子代理完整报告写入文件，只回短契约：状态、改动/产物路径、单行验证摘要、遗留问题、报告路径 |
| 按需读取 | 主代理只读摘要、台账与验证命令输出，不把子代理长报告整篇灌入上下文 |
| 台账恢复 | 调度台账落固定文件；上下文压缩或续跑时以台账 + git 状态为准，不重派已完成任务 |

### 2. 并发执行且无冲突

| 机制 | 做法 |
|------|------|
| 写入范围显式化 | 每项任务声明写入范围、禁止触碰范围、共享资源；**单文件单写者** |
| 共享非文件资源纳入冲突 | 同 git 工作区/分支并发写、同一 manifest/lockfile、同一构建产物目录、同一迁移链、同一端口/dev server/浏览器/容器、同一 DB/测试库、共享环境变量，均按冲突处理 |
| 依赖图与就绪前沿 | 有依赖的任务串行；第 N 批 = 前置均已完成且彼此无冲突的待办任务 |
| 冲突预检表 | 派发前为共享文件/接口/资源的任务对记录冲突判定与裁决，写入台账；拿不准按冲突处理 |
| 批次屏障 | 同一批在一条消息里并发派发，上限 5；本批全部回传并验收后，才解锁下一批 |
| 共享面治理 | 共享文件、barrel/index、类型/配置/schema、迁移链指定唯一 owner；接口先串行抽出契约或固定命名，不为并行造 stub |
| 隔离与集成 | 必须并发改同一仓库时，用互斥写入范围，或独立 worktree/分支/临时副本、独立端口/测试库/DB 分支；worktree 只隔离工作区、不消除冲突，验收后由集成子代理按序合并 |
| worker 不再派发 | 子代理不得自行派 review/helper，审查与集成由调度者另派；平台层可用权限白名单或 `subagent_depth` 兜底 |
| 失败熔断 | 短契约状态枚举 `DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED`；返工换新子代理，重派一次仍失败则标阻塞上报 |

## 使用方式

### 1. 安装技能

把需要的技能目录复制到代理的技能目录，例如：

```powershell
# OpenCode / 通用 Agent Skills 目录
Copy-Item -Recurse .\skills\<skill-name> "$HOME\.agents\skills\<skill-name>"
# 或 OpenCode 项目级目录
Copy-Item -Recurse .\skills\<skill-name> ".<project>\.opencode\skills\<skill-name>"
```

技能只在需要时加载；`SKILL.md` 的 frontmatter `description` 决定何时触发。也可在对话中直接 `@<skill-name>` 或点名技能名。

### 2. 安装 `/subagents` 命令（OpenCode）

```powershell
Copy-Item .\commands\subagents.md "$HOME\.config\opencode\commands\subagents.md"
```

然后在 OpenCode 中执行 `/subagents <任务描述>`。命令让主工作流只做调度，把任务拆成按依赖与资源冲突分层的批次，同批无冲突任务并发派发。

命令与 `subagent-orchestration` 技能规则一致：命令是 OpenCode 的入口模板，技能是可被任意工作流加载的规范。

## 同类技能与调研

详细调研报告见 [docs/research/parallel-subagent-skills.md](docs/research/parallel-subagent-skills.md)（2026-12-16，以一手来源核实）。主要同类实践：

| 项目 / 技能 | 对「上下文干净」 | 对「无冲突并发」 |
|-------------|------------------|------------------|
| [obra/superpowers](https://github.com/obra/superpowers) `subagent-driven-development` | 每个子代理全新上下文、不继承会话历史；brief/report 文件 + 短契约回报；台账 `progress.md` | 实现子代理禁止并行；派发前做冲突预检表；worker 不派发 |
| [obra/superpowers](https://github.com/obra/superpowers) `dispatching-parallel-agents` | 提示词自包含、不继承历史 | 只并行无共享状态、无顺序依赖的问题域；同一条回复发多个 dispatch |
| [mattpocock/skills](https://github.com/mattpocock/skills) `implement-spec` | 实现者通过 context pointers 交流，不粘贴摘要 | 任务图 + 阻塞边 + 就绪前沿；每实现者独立 worktree/分支，merger 子代理合入集成分支；明确 worktree 只推迟冲突 |
| [mattpocock/skills](https://github.com/mattpocock/skills) `ea`（原 chief-of-staff） | 每个任务交后台全新上下文子代理；context pointers 简报 | 非并发编排 |
| [automazeio/ccpm](https://github.com/automazeio/ccpm) | 每 issue 进度文件 | `depends_on` / `parallel` / `conflicts_with`；共享文件让路、数据库分支隔离 |
| [wshobson/agents](https://github.com/wshobson/agents) `parallel-feature-development` | 任务模板含 Owned Files / Interface Contracts | `One owner per file`；共享文件单一 owner；接口契约只读 |
| [GeiserX/sstack](https://github.com/GeiserX/sstack) `implement` | 每个写者独立上下文与验收标准 | 非重叠文件所有权 + 禁止路径声明；串行集成 |
| [sickn33/agentic-awesome-skills](https://github.com/sickn33/agentic-awesome-skills) `subagent-orchestrator` | 每个 agent 单独 Context Packet（Files to read / Files to write / Do NOT read） | 按依赖轮次执行、轮次间检查越界与冲突、失败只修具体文件 |
| Claude Code subagents / agent teams / dynamic workflows | 独立上下文窗口，只回摘要 | 原生后台子代理、`isolation: worktree`、任务依赖解锁、`parallel()` |
| OpenCode `subagent` 工具 | 子代理在独立子会话中运行 | 默认后台并回传 `sessionID`；同一条消息/同一 `execute` 内并行调用；提供 worktree 工具 |

总体判断：**同类技能存在，但多各覆盖一半**——`superpowers` 的上下文纪律与冲突预检最强，`implement-spec` 的任务图 + 就绪前沿 + 集成子代理最完整，`ccpm` / `wshobson` 的资源冲突声明最细。本库的 `subagent-orchestration` 与 `/subagents` 把「上下文干净」和「无冲突并发」合并成一套可执行规则，并适配 OpenCode 后台 `subagent` 的批次屏障与短契约。

## 新增技能规范

1. 目录：`skills/<kebab-case-name>/SKILL.md`。
2. Frontmatter 必填 `name`（与目录名一致的小写连字符名）与 `description`（写清「做什么 + 何时使用」）。
3. 建议补 `metadata.author: phinnpeng` 与 `metadata.version`。
4. 可选资源放在技能目录下：`agents/openai.yaml`、`scripts/`、`references/`、`template/`、`assets/`。
5. `SKILL.md` 保持可独立执行：目标、何时使用、流程步骤、汇报格式、原则。

## 许可

[MIT](LICENSE) © PhinnPeng
