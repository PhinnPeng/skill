# PhinnPeng Skill Library

PhinnPeng 的通用 Agent Skill 技能库：多代理调度——主工作流保持干净上下文，无冲突的任务并发派发给子代理执行。

## 目录结构

```text
.
├── README.md
├── LICENSE
├── scripts/check-skills.mjs          # 校验 frontmatter + 手动调用元数据同步
└── skills/
    └── agent-orch/
        ├── SKILL.md                  # 精简操作入口（仅手动调用）
        ├── agents/openai.yaml        # Codex 手动调用策略（非通用规范）
        ├── references/
        │   ├── conflict-and-batches.md
        │   └── scripts.md
        └── scripts/orchestrator.mjs  # Node ≥18，零依赖，init/preflight/ledger/report
```

技能格式遵循 Agent Skills 约定（`name` + `description` frontmatter）；`agents/openai.yaml` 仅用于补齐 Codex 的手动调用策略。

## 技能列表

| 技能 | 用途 | 版本 |
|------|------|------|
| [agent-orch](skills/agent-orch/SKILL.md) | 主工作流作为调度者：拆解任务图，按依赖、写入范围与共享资源判冲突，无冲突任务滚动并发派发（上限 5，任一任务验收后立即补位），冲突或依赖任务串行；子代理新鲜上下文、产物落文件、短契约回报，主上下文只保留调度信息 | 0.1.1 |

## 必须手动调用（仅手动生效）

本仓库**所有技能都设为手动调用**，不随普通任务由模型自动触发：

| 宿主 | 元数据位置 | 值 |
|------|-----------|-----|
| Claude Code / OpenCode | `SKILL.md` frontmatter | `disable-model-invocation: true` |
| Codex | `agents/openai.yaml` | `policy.allow_implicit_invocation: false` |

- 调用方式：用户显式 `@agent-orch`、平台技能选择器，或命令入口点名技能。
- 两者必须同步；`scripts/check-skills.mjs` 会校验所有技能都是手动调用并已同步（提交前本地运行；可接入 CI）。
- 注意：部分宿主会把手动技能从“模型可见技能列表”隐藏，模型可能误报未安装；显式调用仍有效。
- 手动技能的 `description` 面向人（用途说明），不写 `Use when...` 触发短语。

## 脚本化关键操作

`scripts/orchestrator.mjs` 为单文件零依赖 Node ESM（Node ≥ 18，跨 Windows/macOS/Linux），stdout 恒为 JSON，stderr 为简短说明；退出码 `0` 成功、`1` 校验/git 失败、`2` 参数/环境错误。脚本失败时不退回手写流程。

```bash
node scripts/orchestrator.mjs init --slug <kebab-slug> [--task-root <dir>] [--skill <name>]
node scripts/orchestrator.mjs ledger validate|upsert-task --task-dir <dir> [--input <json-file|->]
node scripts/orchestrator.mjs preflight --task-dir <dir>
node scripts/orchestrator.mjs report --task-dir <dir> [--out summary.md]
```

| 子命令 | 职责 |
|--------|------|
| `init` | 解析项目根、生成 `<项目根>/.agent/<skill>/<YYYYMMDD>-<slug>`（重名 `-2`）、建任务目录（`briefs/reports/verify/inputs`）与 `ledger.json`、向 `.git/info/exclude` 写入只针对当前技能任务根的忽略规则、校验未跟踪 |
| `ledger` | 校验台账；新增/部分更新任务（状态枚举、依赖、写入范围、共享资源、重试、阻塞） |
| `preflight` | 校验依赖无环/写范围不重叠/共享资源不冲突，计算冲突表、每波次 ≤5 的建议波次、`max_parallel` 与串行化警告，写回 `ledger.json.preflight` |
| `report` | 从台账生成 Markdown 汇总（stdout JSON 的 `markdown` 字段，可 `--out` 写入任务目录 `summary.md`） |

## 两大目标与保障机制

### 1. 主代理上下文干净、无污染

| 机制 | 做法 |
|------|------|
| 只调度 | 主代理只做规划、判冲突、派发、验收、汇总；调查、实现、排查交子代理 |
| 新鲜上下文 | 每个子代理全新上下文，不继承主会话历史，由简报构造其所需信息 |
| 指针式简报 | 简报给文件/事项路径与事实边界，不粘贴大段对话或整份计划 |
| 产物落文件 | 子代理完整报告写入 `reports/<task-id>.md`，只回短契约：状态、改动/产物路径、单行验证摘要、遗留问题、报告路径 |
| 按需读取 | 主代理只读摘要、台账与验证命令输出，不把子代理长报告整篇灌入上下文 |
| 台账恢复 | `ledger.json` 由脚本维护；上下文压缩或续跑时以台账 + git 状态为准，不重派已完成任务 |

### 2. 并发执行且无冲突

| 机制 | 做法 |
|------|------|
| 写入范围显式化 | 每项任务声明 `write_scope`、`forbidden`、`shared_resources`；**单文件单写者** |
| 共享非文件资源纳入冲突 | 同 git 工作区/分支、manifest/lockfile、构建产物目录、迁移链、全局配置、端口/dev server/浏览器/容器、DB/测试库、共享环境变量均以 token 声明并判冲突 |
| 依赖图与就绪前沿 | 有依赖串行；`preflight` 对非 `done` 任务按依赖+冲突分层，输出建议波次与 `max_parallel` |
| 冲突预检 | 有依赖按依赖排序，否则按登记顺序串行；需要改顺序就调整登记顺序或改为依赖；串行化计划给出 `NO_PARALLELISM` / `SHARED_RESOURCE_ALL` / `CHAINED_DEPENDENCIES` 警告 |
| 滚动调度 | 同波次在一条消息里并发派发，同时运行上限 5；任一任务返回并验收后重跑 `preflight`，有空位就立即补位派发已就绪任务，不等整批结束 |
| 最大化并发 | 只有真实产物依赖才写 `depends_on`；要并行改同一仓库的任务拆到独立 worktree/分支并使用不同 `worktree:<id>` 令牌，禁止给无冲突任务统一挂同一 worktree 令牌 |
| 共享面治理 | 共享文件、barrel/index、类型/配置/schema、迁移链指定唯一 owner；接口先串行抽出契约或固定命名 |
| 隔离与集成 | 必须并发改同一仓库时用互斥写入范围或独立 worktree/分支、临时副本、独立端口/测试库/DB 分支；worktree 只隔离工作区、不消除冲突，验收后由集成子代理按序合并 |
| worker 不再派发 | 子代理不得自行派 review/helper，审查与集成由调度者另派；平台层可用权限白名单或 `subagent_depth` 兜底 |
| 失败熔断 | 回报状态枚举 `DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED`；返工换新子代理，重派一次仍失败则标阻塞上报 |

### 3. 任务存储与忽略（通用 Agent 社区约定，非官方规范）

```text
<项目根>/.agent/<skill-name>/                # 按技能隔离；本技能即 .agent/agent-orch/
├── .gitignore                               # 内容为 *，仅自忽略当前技能任务根
└── <YYYYMMDD>-<slug>/
    ├── ledger.json                          # 唯一权威台账（脚本读写）
    ├── summary.md                           # 可选：report --out 生成
    ├── briefs/<task-id>.md
    ├── reports/<task-id>.md
    ├── verify/<task-id>.log                 # 单任务验证输出；集成/全量为 final-<scope>.log
    ├── inputs/<task-id>[-<purpose>].json    # ledger upsert-task 输入载荷
    └── scripts/                             # 可选：一次性辅助脚本（按需创建）
```

- **项目根**：git 仓库取 `git rev-parse --show-toplevel`（worktree 中即该 worktree 根），非 git 项目用当前工作目录；任务目录始终落在当前 worktree 的 `.agent/<skill-name>/` 下，不使用仓库外临时目录；`--task-root` 仅作逃生口。
- **目录最小化**：任务目录根只允许 `ledger.json` 与可选 `summary.md`，其余文件一律进子目录。
- **忽略范围**：只忽略当前技能自己的任务根——默认写 `.git/info/exclude`（各 worktree 共享、不弄脏 tracked `.gitignore`），不可写时才回退项目根 `.gitignore`；任务根内 `.gitignore` 为 `*`；不忽略整个 `.agent/`，不改其他技能目录。
- **保留**：任务结束不自动删除，汇报给出任务目录路径。

## 使用方式

把整个技能目录（含 `references/`、`scripts/`、`agents/`）复制到代理的技能目录：

```powershell
# 用户级通用 Agent Skills 目录
Copy-Item -Recurse .\skills\agent-orch "$HOME\.agents\skills\agent-orch"
# 或项目级 Agent Skills 目录
Copy-Item -Recurse .\skills\agent-orch "<project>\.agents\skills\agent-orch"
```

然后手动调用技能（如 `@agent-orch`）。技能加载后按其流程运行 `scripts/orchestrator.mjs`；完整 CLI 与 schema 见技能的 `references/scripts.md`。

## 新增技能规范

1. 目录：`skills/<kebab-case-name>/SKILL.md`；`SKILL.md` 保持精简，细则放 `references/`，机械操作放 `scripts/`。
2. Frontmatter 必填 `name`（与目录名一致）、`description`（面向人）、`disable-model-invocation: true`。
3. 同步 `agents/openai.yaml`：`policy.allow_implicit_invocation: false`，并填写 `interface.display_name` / `short_description`。
4. `SKILL.md` 固定结构：`标题 → 目的 → 何时使用（含不适用）→ 前置条件 → 硬约束 → Instructions（工作流程）→ 可用脚本 → Examples（使用示例）→ 简报/短契约 → 失败处理 → 原则 → 已知限制 → 故障排查 → 参考`。
5. 脚本约定：Node ESM `.mjs`、Node ≥ 18、零第三方依赖、stdout JSON、stderr 简短说明、退出码 `0/1/2`、失败不静默退回。
6. 提交前运行 `node scripts/check-skills.mjs`。

## 许可

[MIT](LICENSE) © PhinnPeng
