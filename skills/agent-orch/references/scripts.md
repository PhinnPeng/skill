# Orchestrator 脚本文档

`scripts/orchestrator.mjs` 是单文件、零第三方依赖的 Node.js ESM 脚本（Node ≥ 18，兼容 Windows / macOS / Linux）。以下命令中的脚本与引用路径都相对**技能目录**（`SKILL.md` 所在目录）；`<taskDir>` 指 `init` 创建并返回的任务目录。

## 1. 调用契约

- **stdout**：单个 JSON 对象（成功 `{ "ok": true, ... }`；失败 `{ "ok": false, "command": ..., "error": { "code", "message", "details?" } }`）。
- **stderr**：简短人类可读说明（失败时一行 `[orchestrator] ...`）。
- **退出码**：`0` 成功；`1` 校验/冲突/git 状态失败；`2` 参数或环境错误（如参数缺失、目录不存在、`git` 不可用）。
- **执行者**：脚本只由**编排子代理**运行；主会话与 worker 子代理不调用 `orchestrator.mjs`。
- Node 缺失或脚本失败时**不静默退回手写流程**：读取 stdout JSON 的 `error.message` / `error.details`，修复后重跑脚本。

## 2. 任务存储与忽略

- 项目根：`git rev-parse --show-toplevel`（在 git worktree 中返回当前 worktree 根）；非 git 仓库用当前工作目录。
- 默认任务根：`<项目根>/.agent/<skill-name>/`（本技能为 `<项目根>/.agent/agent-orch/`）；显式 `--task-root <dir>` 仅作非 git 仓库或特殊情况的逃生口，普通仓库任务不使用仓库外临时目录。
- 任务目录：`<任务根>/<YYYYMMDD>-<slug>/`；同日同 slug 重名自动追加 `-2`、`-3`…；任务结束保留，不自动删除。
- 目录内容：

```text
.agent/<skill-name>/                     # 任务根
├── .gitignore                           # 内容为 *（自忽略）
├── wiki/                                # 项目级 wiki（仅编排子代理读写，不参与脚本命令）
│   ├── index.md                         # 页面链接 + 一行摘要
│   └── <topic-slug>.md                  # 一页一事；规范见 ea-protocol.md
└── <YYYYMMDD>-<slug>/                   # 任务目录
    ├── ledger.json                      # 唯一权威台账（脚本读写；轻量模式为空骨架）
    ├── summary.md                       # 可选：report --out 生成的汇总
    ├── briefs/<task-id>.md              # 编排子代理写的 worker 简报
    ├── reports/<task-id>.md             # worker 完整报告
    ├── verify/<task-id>.log             # 单任务验证输出
    ├── verify/final-<scope>.log         # 集成/全量验证输出（如 final-e2e.log）
    ├── inputs/<task-id>[-<purpose>].json # ledger upsert-task 输入载荷
    └── scripts/                         # 可选：一次性辅助脚本（按需创建）
```

- 任务目录根只允许 `ledger.json` 与可选 `summary.md`；其他文件一律进子目录，禁止在根散落 `session-T*.json` / `status-T*.json` 等文件。
- 忽略规则只针对当前技能任务根：
  - 默认写入 `.git/info/exclude`（所有 worktree 共享，不修改 tracked 文件，不产生 dirty path）；
  - `.git/info/exclude` 不可写时才回退项目根 `.gitignore` 追加任务根相对路径；
  - 任务根内 `.gitignore` 内容为 `*`（自忽略）；
  - 不忽略整个 `.agent/`，不改其他技能目录的规则；
  - 任务根内若有已跟踪文件则 `init` 失败（exit 1），需先 `git rm -r --cached <path>`。

## 3. `init`

创建任务目录、忽略规则与 `ledger.json` 骨架。幂等：同参数重复调用会创建带 `-2` 后缀的新任务目录。

```bash
node scripts/orchestrator.mjs init --slug fix-login [--skill agent-orch] \
  [--task-root <dir>] [--project-root <dir>] [--date YYYYMMDD]
```

| 选项 | 说明 |
|------|------|
| `--slug` | 必填，kebab-case 任务短名（`a-z0-9` 与单个 `-`），最长 64 |
| `--skill` | 技能名，默认取 `agent-orch`；其他技能调用本脚本时传自己的 `name` |
| `--task-root` | 仅作逃生口：显式指定当前技能任务根（不再拼 `.agent/<skill>`）；普通仓库任务用默认根 |
| `--project-root` | 覆盖默认项目根检测 |
| `--date` | 覆盖日期（`YYYYMMDD`，测试/补录用） |

成功输出（节选）：

```json
{
  "ok": true,
  "command": "init",
  "skill": "agent-orch",
  "slug": "fix-login",
  "project_root": "F:/WorkSpace/PaceUp",
  "task_root": "F:/WorkSpace/PaceUp/.agent/agent-orch",
  "task_dir": "F:/WorkSpace/PaceUp/.agent/agent-orch/20261217-fix-login",
  "task_dir_name": "20261217-fix-login",
  "files": {
    "ledger": ".../ledger.json",
    "briefs_dir": ".../briefs",
    "reports_dir": ".../reports",
    "verify_dir": ".../verify",
    "inputs_dir": ".../inputs"
  },
  "git": {
    "is_repo": true,
    "ignored": true,
    "ignored_by": ".git/info/exclude:12:.agent/agent-orch/",
    "tracked": false,
    "root_gitignore": { "target": "git-info-exclude", "changed": true, "fallback": false }
  },
  "next_actions": ["..."]
}
```

在 git worktree 中运行时，`project_root` 是该 worktree 根，`task_dir` 落在该 worktree 下的 `.agent/agent-orch/<YYYYMMDD>-<slug>/`；`.git/info/exclude` 为各 worktree 共享，无需改 `.gitignore`，不会触发 worktree preflight 的 `WORKTREE MOVED`。

## 4. `ledger`

### 4.1 `validate`

```bash
node scripts/orchestrator.mjs ledger validate --task-dir <taskDir>
```

校验 `ledger.json`：schema 版本、技能名、任务字段、ID 唯一、`depends_on` 引用存在、依赖无环。成功输出 `valid: true`、`task_count`、状态计数 `counts`。

### 4.2 `upsert-task`

新增或部分更新任务。输入为 JSON 文件或 stdin（`--input -`）；载荷文件统一放 `<taskDir>/inputs/<task-id>[-<purpose>].json`（如 `T1.json`、`T1-done.json`、`T1-session.json`），中文内容用 `write` 工具落盘后再传路径，避免 shell 编码问题。

```bash
node scripts/orchestrator.mjs ledger upsert-task --task-dir <taskDir> --input <taskDir>/inputs/T1.json
```

任务字段（新增时 `id`、`goal` 必填；更新时只需 `id` + 要改的字段；未知字段报错）：

```json
{
  "id": "T1",
  "goal": "实现登录接口",
  "status": "pending",
  "depends_on": [],
  "write_scope": ["src/auth/login.ts", "tests/auth/login.test.ts"],
  "forbidden": ["src/auth/index.ts"],
  "shared_resources": [],
  "acceptance": "登录成功返回 200，失败返回 401；测试通过",
  "verify_commands": ["npx prettier@3.9.10 --check src/auth/login.ts", "npm test -- tests/auth/login.test.ts"],
  "session_id": null,
  "retries": 0,
  "blocker": null,
  "artifacts": []
}
```

- 默认值：`status: "pending"`、`depends_on: []`、`write_scope: []`、`forbidden: []`、`shared_resources: []`、`acceptance: ""`、`verify_commands: []`、`session_id: null`、`retries: 0`、`blocker: null`、`artifacts: []`。
- `status` 枚举：`pending` / `in_progress` / `done` / `done_with_concerns` / `needs_context` / `needs_decision` / `blocked`。`needs_decision` 表示等待用户拍板：问题摘要写入 `blocker`；用户答复后由编排子代理把决定写入 `inputs/<task-id>-decision.json` 并恢复为 `pending` 或 `in_progress`、清空 `blocker`。
- 派发前先 `upsert-task` 置 `status: "in_progress"`（`session_id: null`），调用返回后再补 `session_id`；调用被平台中断/aborted 时先查台账 `in_progress` 任务、`reports/` 与已有子会话/后台结果，确认未运行后再重派。
- 轻量模式（仅单任务、无依赖、无并发需要）跳过 `ledger upsert-task` 与 `preflight`，`ledger.json` 保持 `init` 创建的空骨架（`tasks: []`）；任务目录与忽略规则不变。
- `verify_commands` 至少一项针对改动语言的快速格式/静态检查（如 `npx prettier@3.9.10 --check <改动文件>` 或仓库 format gate），不能只有目标单测。
- `write_scope` / `forbidden` 必须是项目内相对路径（禁止绝对路径与 `..`）；`*.` 通配可用于 `write_scope`，冲突检测采用保守前缀。
- `shared_resources` 会被规范化为去空白小写；同一 token 视为冲突（如 `worktree:comment-followup`、`port:5173`、`db:test`、`manifest:package.json`）。不要给本可并行的任务统一挂同一个 worktree 令牌。
- 每次 `upsert-task` 会删除 `preflight` 字段（标记调度结果过期），之后必须重跑 `preflight`。新增任务时允许先写 `depends_on` 指向稍后添加的任务；引用是否存在、依赖是否成环由 `ledger validate` 与 `preflight` 统一校验。

## 5. `preflight`

```bash
node scripts/orchestrator.mjs preflight --task-dir <taskDir>
```

读取 `ledger.json`，对非 `done` 任务做冲突预检与分层，并把结果写回 `ledger.json.preflight`：

- **冲突类型**：`write_scope_overlap`（写入范围重叠/包含/通配相交）、`shared_resource`（共享资源 token 相同）。
- **裁决**：已有依赖顺序时按依赖；否则按任务在 `ledger.json` 中的登记顺序串行（先登记的在前）。
- **建议波次**：依赖边 + 冲突串行边组成约束图，最长路径分层，每层按登记顺序、每波次最多 5 个；`done` 任务视为历史，不参与调度。`batches` 是建议波次，不是屏障；派发采用滚动调度（运行中上限 5，任一任务验收后重跑 `preflight` 并补位派发已就绪任务）。
- **并发提示**：`max_parallel` 为理论上限；`warnings` 在计划被串行化时给出提示（不失败）：
  - `NO_PARALLELISM`：`max_parallel=1` 且非 `done` 任务多于 1 个；
  - `SHARED_RESOURCE_ALL`：所有非 `done` 任务共享同一 `shared_resources` 令牌（附 `resources`）；
  - `CHAINED_DEPENDENCIES`：所有非 `done` 任务构成单条依赖链（附链顺序 `tasks`）。
- **失败**：依赖环（`DEPENDENCY_CYCLE`）、未知依赖（`UNKNOWN_DEPENDENCY`）、冲突边成环（`SCHEDULE_CYCLE`）exit 1。

成功输出（节选）：

```json
{
  "ok": true,
  "command": "preflight",
  "valid": true,
  "dispatch_mode": "rolling",
  "active_task_count": 4,
  "max_parallel": 2,
  "batches": [["T1", "T3"], ["T2", "T4"]],
  "conflicts": [
    { "tasks": ["T1", "T2"], "type": "write_scope_overlap", "detail": "src/auth <-> src/auth/login.ts", "resolution": "serialize: T1 before T2" }
  ],
  "dependencies": [{ "from": "T1", "to": "T3" }],
  "warnings": []
}
```

## 6. `report`

```bash
node scripts/orchestrator.mjs report --task-dir <taskDir> [--out summary.md]
```

- 校验 `ledger.json` 后生成 Markdown 汇总（stdout JSON 的 `markdown` 字段）。
- `--out <relative-file>` 可选：相对 `<taskDir>` 写入只读视图（禁止 `..`/绝对路径逃出任务目录），例如 `summary.md`；该文件位于已忽略的任务目录内，也是任务目录根唯一允许的可选文件。
- 未运行 `preflight`（或台账修改后已过期）时，`preflight_present: false`，Markdown 中标注需重新运行 `preflight`。
- 汇总包含 `最大并发`、冲突预检、`并发提示`（warnings）与 `阻塞项`；状态计数与 `counts` 包含 `needs_decision`；`阻塞项` 不含 `status: "done"` 的任务（即使带有历史 `blocker` 记录），包含 `needs_decision` 等待用户决策的问题摘要；表内报告/产物列对同一路径去重（如 `reports/T1.md` 只出现一次）。

## 7. `ledger.json` 结构

```json
{
  "schema_version": 1,
  "skill": "agent-orch",
  "slug": "fix-login",
  "date": "20261217",
  "created_at": "2026-12-17T00:00:00.000Z",
  "updated_at": "2026-12-17T00:00:00.000Z",
  "tasks": [],
  "preflight": {
    "computed_at": "2026-12-17T00:05:00.000Z",
    "valid": true,
    "schedule_basis": "non_done_tasks",
    "dispatch_mode": "rolling",
    "max_batch_size": 5,
    "max_parallel": 2,
    "batches": [],
    "conflicts": [],
    "dependencies": [],
    "warnings": []
  }
}
```

`preflight` 字段由脚本维护，不要手改；`tasks` 只通过 `ledger upsert-task` 修改。`ledger.json` schema 不变，`needs_decision` 只是新增的合法状态值；`wiki/` 位于任务根下（任务目录同级），不由脚本读写，也不进入 ledger。

## 8. 帮助

```bash
node scripts/orchestrator.mjs help
node scripts/orchestrator.mjs --help
```
