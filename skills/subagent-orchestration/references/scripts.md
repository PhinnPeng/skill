# Orchestrator 脚本文档

`scripts/orchestrator.mjs` 是单文件、零第三方依赖的 Node.js ESM 脚本（Node ≥ 18，兼容 Windows / macOS / Linux）。以下命令中的脚本与引用路径都相对**技能目录**（`SKILL.md` 所在目录）；`<taskDir>` 指 `init` 创建并返回的任务目录。

## 1. 调用契约

- **stdout**：单个 JSON 对象（成功 `{ "ok": true, ... }`；失败 `{ "ok": false, "command": ..., "error": { "code", "message", "details?" } }`）。
- **stderr**：简短人类可读说明（失败时一行 `[orchestrator] ...`）。
- **退出码**：`0` 成功；`1` 校验/冲突/git 状态失败；`2` 参数或环境错误（如参数缺失、目录不存在、`git` 不可用）。
- Node 缺失或脚本失败时**不静默退回手写流程**：读取 stdout JSON 的 `error.message` / `error.details`，修复后重跑脚本。

## 2. 任务存储与忽略

- 项目根：`git rev-parse --show-toplevel`；非 git 仓库用当前工作目录。
- 默认任务根：`<项目根>/.agent/tasks/<skill-name>/`；显式 `--task-root <dir>` 直接作为当前技能任务根。
- 任务目录：`<任务根>/<YYYYMMDD>-<slug>/`；同日同 slug 重名自动追加 `-2`、`-3`…；任务结束保留，不自动删除。
- 目录内容：

```text
.task-dir/
├── ledger.json          # 唯一权威台账（脚本读写）
├── briefs/<task-id>.md  # 主代理写的子代理简报
├── reports/<task-id>.md # 子代理完整报告
└── verify/<task-id>.log # 验证输出（可选）
```

- 忽略规则只针对当前技能任务根：
  - 任务根内 `.gitignore` 内容为 `*`（自忽略）；
  - 项目根 `.gitignore` 追加任务根相对路径（默认 `.agent/tasks/<skill-name>/`）；
  - 项目根 `.gitignore` 不可写时改用 `.git/info/exclude`；
  - 不忽略整个 `.agent/`，不改其他技能目录的规则；
  - 任务根内若有已跟踪文件则 `init` 失败（exit 1），需先 `git rm -r --cached <path>`。

## 3. `init`

创建任务目录、忽略规则与 `ledger.json` 骨架。幂等：同参数重复调用会创建带 `-2` 后缀的新任务目录。

```bash
node scripts/orchestrator.mjs init --slug fix-login [--skill subagent-orchestration] \
  [--task-root <dir>] [--project-root <dir>] [--date YYYYMMDD]
```

| 选项 | 说明 |
|------|------|
| `--slug` | 必填，kebab-case 任务短名（`a-z0-9` 与单个 `-`），最长 64 |
| `--skill` | 技能名，默认取 `subagent-orchestration`；其他技能调用本脚本时传自己的 `name` |
| `--task-root` | 显式指定当前技能任务根（不再拼 `.agent/tasks/<skill>`） |
| `--project-root` | 覆盖默认项目根检测 |
| `--date` | 覆盖日期（`YYYYMMDD`，测试/补录用） |

成功输出（节选）：

```json
{
  "ok": true,
  "command": "init",
  "skill": "subagent-orchestration",
  "slug": "fix-login",
  "task_root": ".../.agent/tasks/subagent-orchestration",
  "task_dir": ".../.agent/tasks/subagent-orchestration/20261217-fix-login",
  "task_dir_name": "20261217-fix-login",
  "files": {
    "ledger": ".../ledger.json",
    "briefs_dir": ".../briefs",
    "reports_dir": ".../reports",
    "verify_dir": ".../verify"
  },
  "git": {
    "is_repo": true,
    "ignored": true,
    "ignored_by": ".gitignore:5:.agent/tasks/subagent-orchestration/",
    "tracked": false,
    "root_gitignore": { "changed": true, "target": "project-gitignore", "entry": ".agent/tasks/subagent-orchestration/" }
  },
  "next_actions": ["..."]
}
```

## 4. `ledger`

### 4.1 `validate`

```bash
node scripts/orchestrator.mjs ledger validate --task-dir <taskDir>
```

校验 `ledger.json`：schema 版本、技能名、任务字段、ID 唯一、`depends_on` 引用存在、依赖无环。成功输出 `valid: true`、`task_count`、状态计数 `counts`。

### 4.2 `upsert-task`

新增或部分更新任务。输入为 JSON 文件或 stdin（`--input -`）；中文内容建议写文件或用 `write` 工具落盘后再传路径，避免 shell 编码问题。

```bash
node scripts/orchestrator.mjs ledger upsert-task --task-dir <taskDir> --input task.json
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
  "verify_commands": ["npm test -- tests/auth/login.test.ts"],
  "session_id": null,
  "retries": 0,
  "blocker": null,
  "artifacts": []
}
```

- 默认值：`status: "pending"`、`depends_on: []`、`write_scope: []`、`forbidden: []`、`shared_resources: []`、`acceptance: ""`、`verify_commands: []`、`session_id: null`、`retries: 0`、`blocker: null`、`artifacts: []`。
- `status` 枚举：`pending` / `in_progress` / `done` / `done_with_concerns` / `needs_context` / `blocked`。
- `write_scope` / `forbidden` 必须是项目内相对路径（禁止绝对路径与 `..`）；`*.` 通配可用于 `write_scope`，冲突检测采用保守前缀。
- `shared_resources` 会被规范化为去空白小写；同一 token 视为冲突（如 `port:5173`、`db:test`、`manifest:package.json`）。
- 每次 `upsert-task` 会删除 `preflight` 字段（标记调度结果过期），之后必须重跑 `preflight`。新增任务时允许先写 `depends_on` 指向稍后添加的任务；引用是否存在、依赖是否成环由 `ledger validate` 与 `preflight` 统一校验。

## 5. `preflight`

```bash
node scripts/orchestrator.mjs preflight --task-dir <taskDir>
```

读取 `ledger.json`，对非 `done` 任务做冲突预检与分批，并把结果写回 `ledger.json.preflight`：

- **冲突类型**：`write_scope_overlap`（写入范围重叠/包含/通配相交）、`shared_resource`（共享资源 token 相同）。
- **裁决**：已有依赖顺序时按依赖；否则按任务在 `ledger.json` 中的登记顺序串行（先登记的在前）。
- **批次**：依赖边 + 冲突串行边组成约束图，最长路径分层，每层按登记顺序、每批最多 5 个；`done` 任务视为历史，不参与调度。
- **失败**：依赖环（`DEPENDENCY_CYCLE`）、未知依赖（`UNKNOWN_DEPENDENCY`）、冲突边成环（`SCHEDULE_CYCLE`）exit 1。

成功输出（节选）：

```json
{
  "ok": true,
  "command": "preflight",
  "valid": true,
  "active_task_count": 4,
  "batches": [["T1", "T3"], ["T2", "T4"]],
  "conflicts": [
    { "tasks": ["T1", "T2"], "type": "write_scope_overlap", "detail": "src/auth <-> src/auth/login.ts", "resolution": "serialize: T1 before T2" }
  ],
  "dependencies": [{ "from": "T1", "to": "T3" }]
}
```

## 6. `report`

```bash
node scripts/orchestrator.mjs report --task-dir <taskDir> [--out summary.md]
```

- 校验 `ledger.json` 后生成 Markdown 汇总（stdout JSON 的 `markdown` 字段）。
- `--out <relative-file>` 可选：相对 `<taskDir>` 写入只读视图（禁止 `..`/绝对路径逃出任务目录），例如 `summary.md`；该文件位于已忽略的任务目录内。
- 未运行 `preflight`（或台账修改后已过期）时，`preflight_present: false`，Markdown 中标注需重新运行 `preflight`。

## 7. `ledger.json` 结构

```json
{
  "schema_version": 1,
  "skill": "subagent-orchestration",
  "slug": "fix-login",
  "date": "20261217",
  "created_at": "2026-12-17T00:00:00.000Z",
  "updated_at": "2026-12-17T00:00:00.000Z",
  "tasks": [],
  "preflight": {
    "computed_at": "2026-12-17T00:05:00.000Z",
    "valid": true,
    "schedule_basis": "non_done_tasks",
    "max_batch_size": 5,
    "batches": [],
    "conflicts": [],
    "dependencies": []
  }
}
```

`preflight` 字段由脚本维护，不要手改；`tasks` 只通过 `ledger upsert-task` 修改。

## 8. 帮助

```bash
node scripts/orchestrator.mjs help
node scripts/orchestrator.mjs --help
```
