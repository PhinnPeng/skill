# PhinnPeng Skill Library

PhinnPeng 的 Agent Skill 技能库：多代理调度——主工作流保持干净上下文，无冲突的任务并发派发给子代理执行。

## 目录结构

```text
.
├── README.md
├── LICENSE
└── skills/
    └── subagent-orchestration/
        └── SKILL.md                # 主工作流调度：上下文隔离 + 无冲突并发
```

技能只依赖标准 `SKILL.md`（Agent Skills 规范：`name` + `description` frontmatter），不绑定特定平台配置。

## 技能列表

| 技能 | 用途 | 版本 |
|------|------|------|
| [subagent-orchestration](skills/subagent-orchestration/SKILL.md) | 主工作流作为调度者：拆解任务图，按依赖、写入范围与共享资源判冲突，无冲突任务并发派发（上限 5），冲突或依赖任务串行；子代理新鲜上下文、产物落文件、短契约回报，主上下文只保留调度信息 | 1.4 |

## 两大目标与保障机制

### 1. 主代理上下文干净、无污染

| 机制 | 做法 |
|------|------|
| 只调度 | 主代理只做规划、判冲突、派发、验收、汇总；调查、实现、排查交子代理 |
| 新鲜上下文 | 每个子代理全新上下文，不继承主会话历史，由简报构造其所需信息 |
| 指针式简报 | 简报给文件/事项路径与事实边界，不粘贴大段对话或整份计划 |
| 产物落文件 | 子代理完整报告写入文件，只回短契约：状态、改动/产物路径、单行验证摘要、遗留问题、报告路径 |
| 按需读取 | 主代理只读摘要、台账与验证命令输出，不把子代理长报告整篇灌入上下文 |
| 台账恢复 | 调度台账与任务产物落项目根 `.agent/tasks/<skill-name>/<YYYYMMDD>-<slug>/`；上下文压缩或续跑时以台账 + git 状态为准，不重派已完成任务 |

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

### 3. 任务存储与忽略约定（通用 Agent 约定，非官方规范）

```text
<项目根>/.agent/tasks/<skill-name>/          # 按技能隔离；.agent 为中性社区命名
├── .gitignore                               # 内容为 *，仅自忽略本技能任务目录
└── <YYYYMMDD>-<slug>/                       # 同日同名追加 -2、-3
    ├── ledger.md
    ├── briefs/<task-id>.md
    ├── reports/<task-id>.md
    └── verify/<task-id>.log
```

- **项目根**：git 仓库取 `git rev-parse --show-toplevel`，非 git 项目用当前工作目录；用户显式指定目录时直接作为当前技能任务根。
- **按技能隔离**：`<skill-name>` 取技能 frontmatter 的 `name`，不同技能互不覆盖。
- **忽略范围**：只忽略当前技能自己的任务根（`.agent/tasks/<skill-name>/` 或显式指定的任务根），不忽略整个 `.agent/`，不修改其他技能的目录。派发前执行 `git check-ignore -q <任务根>`；未忽略则在任务根写 `.gitignore`（内容 `*`）并在项目根 `.gitignore` 追加该目录相对路径；不可写时用 `.git/info/exclude` 兜底并在汇报中注明。
- **不自动清理**：任务结束保留目录并在汇报中给出路径，由用户清理。

## 使用方式

把技能目录复制到代理的技能目录，例如：

```powershell
# 用户级通用 Agent Skills 目录
Copy-Item -Recurse .\skills\subagent-orchestration "$HOME\.agents\skills\subagent-orchestration"
# 或项目级 Agent Skills 目录
Copy-Item -Recurse .\skills\subagent-orchestration "<project>\.agents\skills\subagent-orchestration"
```

技能只在需要时加载；`SKILL.md` 的 frontmatter `description` 决定何时触发。也可在对话中直接 `@subagent-orchestration` 或点名技能名。

## 新增技能规范

1. 目录：`skills/<kebab-case-name>/SKILL.md`。
2. Frontmatter 必填 `name`（与目录名一致的小写连字符名）与 `description`（写清「做什么 + 何时使用」）。
3. 可选字段：`license`、`compatibility`、`metadata`（如 `author`、`version`）、`allowed-tools`。
4. 可选资源目录：`scripts/`、`references/`、`assets/`；保持 `SKILL.md` 精简（建议 < 500 行）。
5. 不添加平台专用配置目录（如 `agents/openai.yaml`），确需时再按目标平台补充。

## 许可

[MIT](LICENSE) © PhinnPeng
