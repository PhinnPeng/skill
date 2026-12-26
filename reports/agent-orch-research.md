# agent-orch 技能现状调研与可调整方向

- 调研日期：2026-12-25（UTC）
- 调研对象：`F:\WorkSpace\skill\skills\agent-orch\`（`SKILL.md`、`scripts/orchestrator.mjs`、`references/`、`agents/openai.yaml`）
- 所在仓库：`F:\WorkSpace\skill\`；当前 `HEAD` 为 `3e9a24d`（2026-12-21 21:05:45 +0800），工作区有未提交改动（`README.md`、`skills/agent-orch/SKILL.md` 各 1 行版本号 `2.1.1 → 0.1.1`）
- 说明：本报告只采用本地一手文件与官方规范/文档/源码（固定到 commit 或明确记录访问日期）。外部来源的抓取状态与限制见 §8、§9；本次未修改被调研技能或仓库其他文件。

## 1. 结论摘要

**版本一句话结论**：`0.1.1` 目前只存在于未提交工作区，`HEAD` 与两份 SkillEvaluator 报告对应的是 `2.1.1`；仓库没有任何 tag、没有 CHANGELOG。若此前从未公开发布，`0.1.1` 可以作为“首次公开预发布基线”，但必须用提交、CHANGELOG、tag 和重新生成的评测报告来证明这是有意重置；若 `2.x` 已被外部消费，则 `0.1.1 < 2.1.1` 是版本回退，应改用 `2.1.2`（仅版本元数据变更）或 `3.0.0`（有破坏性变更时）。当前不能把现有 `reports/` 当作 `0.1.1` 的发布凭证。

**SKILL.md 规范与质量**：`SKILL.md` 的 `name`/`description` 形式合规，正文 159 行、8,282 字符、14,290 字节，低于 Agent Skills 建议的 500 行与 5,000 tokens 量级；SkillEvaluator 质量分 97.5/A，唯一 low 发现是“description 没有说明 WHEN 使用”。但存在三处规范/口径冲突需处理：① `metadata.tags` 是 YAML 数组（`SKILL.md:7`），规范的 `metadata` 是“string → string”；② `disable-model-invocation` 是 Claude Code 扩展字段，claude.ai 上传/Skills API/`package_skill.py` 只接受规范六字段，而本仓库又强制要求该字段；③ 仓库 README 规定手动技能 description 面向人、不写 `Use when...` 触发语（`README.md:42`），与自动可发现性评分规则直接冲突。此外 OpenClaw 按 CJK×4 计得 17,349 字符，可能超过默认读取上限。

**宿主可执行性**：OpenCode 的官方机制与 agent-orch 最吻合（新 child session、始终后台、`sessionID`、`execute` 并行、`subagent` 权限、默认嵌套深度 1），但 tier1 报告称 OpenCode 1.19.5 忽略 `disable-model-invocation`，与当前官方文档冲突，必须按目标版本实测；其默认深度文档写 1 而固定 commit 源码出现 `subagent_depth ?? 2` 的回退值。Claude Code 原语齐全（后台/并发子代理、worktree 隔离、`tools`/`disallowedTools`、环境变量限制嵌套），但“子代理不得再派发”不是默认安全属性，需要权限/工具层硬约束。Codex 官方 Skills/Subagents 页面在本环境返回 403，只能确认 `openai.yaml` 样例与部分源码配置（并发线程上限、V1 `max_depth` 等），不能认定现有调度流程可直接执行，必须做目标版本实测。

**工程风险**：`orchestrator.mjs` 有三项 P0 状态安全问题：`report --out ledger.json` 可覆盖唯一权威台账（`orchestrator.mjs:1218-1225`）；`init` 在忽略/跟踪校验前已经创建目录、`.gitignore` 与 ledger，失败会留下半成品（`:856-917`）；ledger 与 ignore 文件都是无锁读改写，并发 `upsert-task`/`init` 会丢失更新（`:1013-1062`、`:158-175`、`:878-888`）。另有 P1 契约缺口：新任务不强制 `acceptance`/`verify_commands`（`:382-397`、`:1048-1049`）、`artifacts` 不按相对路径校验（`:377`）、无状态迁移规则（`:334-338`）、`forbidden` 只存不用（`:346-348`，preflight 完全未使用）、`shared_resources` 未校验 token 形式（`:349-353`）。`check-skills.mjs` 是极简 YAML 子集解析器，不能替代规范校验或发布前检查（`:29-31`、`:77-79`、`:124-177`）。

**现有报告**：`skillevaluator-quality.json` 为 97.5 A、`overall_passed=true`，但 `publication_status="incomplete"`；`skillevaluator-tier1.json` 为 failed、19 errors/16 warnings，其中 18 个 high 全部是同一项 SkillSpector `AE1` 的重复出现（`scripts/orchestrator.mjs` 部分解析，`static_parse_limit`，行 109–1281），不是已证实的漏洞；Tier2/Tier3 未执行。两份报告生成于 2026-12-21、基于 `2.1.1` 且 digest 为 `sha256:59ec4d56...`，在当前 `0.1.1` 工作区已过期，需要重新生成并完成 AE1 分诊与缺失层级。

**建议顺序**：先修 P0 数据完整性问题并确定版本基线；再做 P1 的 ledger 契约/状态机、宿主硬约束适配、checker 与测试、SkillEvaluator 证据重跑；最后做 P2 的 SKILL.md 长度/描述优化与 preflight 数学口径、日期和测试补强。

## 2. 版本与报告溯源核查

### 2.1 事实

| 项目 | 观察值 | 依据 |
|---|---|---|
| 当前 `HEAD` | `3e9a24d`，2026-12-21 21:05:45 +0800，提交说明“按 SkillEvaluator 评估补齐文档并固定示例版本” | `git log` / `git status` |
| `SKILL.md` 版本字段 | `metadata.version: "0.1.1"` | `skills/agent-orch/SKILL.md:4-6`（工作区） |
| `README.md` 版本表 | `0.1.1` | `README.md:26-28`（工作区） |
| 与 `HEAD` 的差异 | 仅两行：`README.md` 与 `skills/agent-orch/SKILL.md` 的版本号均 `2.1.1 → 0.1.1` | `git diff -- README.md skills/agent-orch/SKILL.md` |
| 未提交/未跟踪状态 | `M README.md`、`M skills/agent-orch/SKILL.md`；未跟踪 `.agents/`、`reports/`、`skills-lock.json` | `git status --short` |
| 标签与变更日志 | `git tag --list` 无输出；仓库无 `CHANGELOG*` 文件 | `git tag`；仓库文件清单 |
| 仓库校验 | `node scripts/check-skills.mjs` 通过：`1 skill(s) validated; manual-invocation metadata is in sync.` | 实际运行输出 |
| 现有质量报告 | `overall_passed=true`、`overall_score=97.5`、grade A、`publication_status="incomplete"`、generated_at `2026-12-21T13:15:28Z` | `reports/skillevaluator-quality.json` 第 235–267 行附近 |
| 现有 tier1 报告 | `overall_status="failed"`、19 errors/16 warnings、publication incomplete、generated_at `2026-12-21T13:16:43Z`、语义版本记录 `2.1.1`、digest `sha256:59ec4d56364efd2a6f630f040e8a513508d0ec2b95d79e438fd744f67fd1490c` | `reports/skillevaluator-tier1.json:908-984`、`:2001-2002` 等 |

### 2.2 版本时间线与一致性

按本仓库提交历史中 `SKILL.md`（重命名前为旧技能路径）的版本字段及当前 diff：

| 阶段 | 版本 | 位置/说明 |
|---|---|---|
| 早期 | `1.0`、`1.1` | 历史版本字段，早于本轮 `2.x` 链路 |
| `22eadc4`（2026-12-17） | `2.0.0` | 任务目录/产物落项目根并检查 `.gitignore` 忽略 |
| `0a3f074`（2026-12-21） | `2.1.0` | 任务目录收口到 `.agent/agent-orch`，滚动并发调度 |
| `3e9a24d`（2026-12-21，`HEAD`） | `2.1.1` | 按 SkillEvaluator 补齐文档；两份报告在随后 10 分钟生成 |
| 工作区（未提交） | `0.1.1` | `README.md:28` 与 `SKILL.md:6` 同步降级；无提交、无 tag、无 CHANGELOG |

`README.md` 与 `SKILL.md` 当前彼此一致，且 `check-skills.mjs` 通过，但该校验器不检查版本单调性、标签、CHANGELOG 或报告新鲜度（见 §5）。因此“校验通过”不等于“版本状态可发布”。

### 2.3 对 `2.1.1 → 0.1.1` 的判断

1. **若只是首次公开前的仓库内开发迭代**：`0.1.1` 可作为“首个预发布基线”解释，但仓库必须明示。最低要求：提交版本变更、在 CHANGELOG 写明“将尚未公开的 2.x 开发编号重置为 0.1.1 预发布基线”、打 `v0.1.1` tag，并针对该提交重跑评测。当前没有任何一项，因此目前只能判为“未完成的重置”。
2. **若 `2.x` 已被其他仓库、锁文件或用户引用**：不能降级到 `0.1.1`，因为语义化版本消费者会把 `0.1.1` 视为更旧版本，锁文件不会自动接受。若无功能/契约破坏，用 `2.1.2`；若有破坏，用 `3.0.0`。
3. **报告一致性**：现有两份报告均对应 `2.1.1` 与旧 digest，且 `publication_status=incomplete`；工作区改成 `0.1.1` 后没有重新评测。当前不得引用这两份报告证明 `0.1.1` 的质量或安全性。

建议执行示例（选择一条，不要两条同时做）：

```text
方案 A（首次公开重置）:
  1) 提交 README.md 与 SKILL.md 的 0.1.1 变更
  2) 新增 CHANGELOG.md，说明与历史 2.x 编号的关系
  3) git tag v0.1.1；在干净工作区重跑 SkillEvaluator 与发布前检查
方案 B（延续 2.x 公开版本）:
  1) 将 README.md:28 与 SKILL.md:6 改为 2.1.2（或 3.0.0）
  2) 提交并打 v2.1.2 / v3.0.0，随后重新生成报告
```

验证方式：发布候选提交上 `git status --porcelain` 为空；`git tag` 指向该提交；`SKILL.md:6` 与 `README.md:28` 相等且与 tag 一致；CHANGELOG 有对应条目；新报告中的 `generated_at` 晚于提交时间、版本/摘要指向该提交。

## 3. SKILL.md 规范、长度与质量分析

### 3.1 对照 Agent Skills 规范

规范来源：[`agentskills/agentskills` 的 `specification.mdx` @ `83021e2`](https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/specification.mdx)、[`best-practices.mdx`](https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/skill-creation/best-practices.mdx)、[`optimizing-descriptions.mdx`](https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/skill-creation/optimizing-descriptions.mdx)（访问 2026-12-25）。规范要点：`name` 必填（1–64，小写字母/数字/连字符，与目录同名，无首尾/连续连字符）；`description` 必填（1–1024）；可选 `license`、`compatibility`（≤500）、`metadata`（字符串键值映射）、`allowed-tools`（实验性）；正文无格式硬限制，但建议 `SKILL.md` 少于 500 行、正文少于约 5,000 tokens、渐进式披露，引用文件保持一层深。

| 检查项 | 当前值/证据 | 判断 |
|---|---|---|
| `name` | `agent-orch`，与目录名一致，kebab-case，`SKILL.md:2` | 合规 |
| `description` | 85 字符，非空，`SKILL.md:3` | 形式合规；语义/触发问题见 §3.2 |
| `metadata` | `author`、`version` 是字符串；`tags: [multi-agent, orchestration, concurrency, task-ledger]` 是 YAML 数组，`SKILL.md:4-7` | **规范文本要求 string→string；`tags` 不是字符串**，严格实现可能拒绝。SkillEvaluator 未单独报错，说明其实现较宽容；`check-skills.mjs:32,58` 把 flow list 当普通字符串，掩盖了类型问题 |
| 手动调用字段 | `disable-model-invocation: true`，`SKILL.md:8` | 不是 Agent Skills 规范字段；见 §3.3 与 §4 |
| 正文长度 | 159 行、8,282 字符、14,290 字节；SkillEvaluator `total_tokens=2070`（characters/4） | 低于规范推荐上限；但 OpenClaw CJK 加权读数 17,349，见 §3.2 |
| 引用与渐进式披露 | `references/conflict-and-batches.md` 与 `references/scripts.md` 位于 `skills/agent-orch/references/`，`SKILL.md:156-159` 只给链接 | 结构良好；仍有过长的说明重复在 `SKILL.md` 中 |
| 必需/未知字段校验 | `check-skills.mjs` 只校验部分字段；SkillEvaluator 报 `unknown_field` low | 需要明确“仓库扩展字段”允许清单，见 §7 |

`metadata.tags` 建议示例（改为字符串，或整体移出 `metadata`）：

```yaml
metadata:
  author: phinnpeng
  version: "0.1.1"
  tags: "multi-agent, orchestration, concurrency, task-ledger"
```

### 3.2 长度、结构与可发现性

- **SkillEvaluator 质量报告**（`reports/skillevaluator-quality.json`）：97.5 分/A，`correctness=100`、`discoverability=90`、`reliability=100`、`efficiency=100`；唯一扣分是 `quality_discoverability` low：“Description doesn't mention WHEN to use this skill”。同时 `metrics.has_instructions=false`，但 `SKILL.md:47` 实际存在 `## Instructions（工作流程）`——这是评分器内部启发式/字段不一致，不应通过删改章节标题来“迎合”；它不影响整体 97.5 分，但应在重跑时核查。
- **可发现性与仓库规范的直接冲突**：`README.md:42` 规定手动技能的 `description` 面向人、不写 `Use when...` 触发短语；SkillEvaluator/部分 harness 则要求“WHEN/Use when”或在前约 60 字符内出现触发信息。tier1 harness 报告（Hermes）指出当前 description 在前 ~60 字符只显示用途开头，触发语（`当你需要拆解多个任务并发调度子代理时手动调用`）在末尾看不到。建议在不违背“面向人”的前提下，把“何时用”前置到第一句/前 60 字符内，而不是硬加英文模板；若希望彻底消除评分器 low，需要仓库明确在两者间取舍。
- **长度口径**：当前 8,282 原生字符，按 OpenClaw 的 CJK 权重（每个中文字符按 4 或更多计）为 17,349，超过 tier1 报告给出的默认约 15,000 字符读取上限（该上限取决于模型上下文，16k/32k/64k 等）。规范 5,000 tokens 的英文经验值不能直接代表 CJK 宿主读取预算；是否被截断取决于部署的 `--context-tokens`。建议先确认目标宿主上限，再决定是否把重复的原则、长示例或故障表移入 `references/`（保留高频 gotchas 与核心硬约束在 `SKILL.md`，符合 best-practices 的“gotchas 留在 SKILL.md”建议）。
- **描述建议示例**（中文、面向人、仍说清触发场景，不写英文模板）：

```yaml
description: 需要拆解多个任务并并发调度子代理、同时保持主上下文干净时手动使用：按依赖、写入范围与共享资源判冲突，滚动并发派发子代理并统一验收汇总。
```

验证：分别在 OpenClaw 目标上下文参数下读取计数、在 Hermes 类前 60 字符预览下检查触发词是否出现、重跑 SkillEvaluator 的 discoverability；改动后应保持 `SKILL.md` 结构测试与 host 手册一致。

### 3.3 `disable-model-invocation` 与手动调用策略

- 当前仓库把 `disable-model-invocation: true` + `agents/openai.yaml` 的 `policy.allow_implicit_invocation: false` 作为所有技能的手动调用同步字段（`README.md:30-42`、`README.md:126-127`；`check-skills.mjs:141-176`）。
- **宿主支持并不统一**：
  - Claude Code 官方 Skills 文档支持 `disable-model-invocation: true`（手动 `/name` 调用；并会阻止被预加载到 subagent/scheduled task）。
  - OpenCode 当前官方文档也承认该字段（`true` 等价于 `metadata.opencode/autoinvoke: false`）；但 tier1 报告基于 OpenCode 1.19.5 的实测称其被忽略，二者冲突，需要按安装版本复测。
  - Hermes 被 tier1 报告标记为忽略该字段；pi 则把手动技能从模型列表隐藏（均见 §6.2）。
  - Claude Code 之外的可移植目标（claude.ai 上传、Skills API、`package_skill.py`）只允许规范六字段 `name`、`description`、`license`、`compatibility`、`metadata`、`allowed-tools`；出现 `disable-model-invocation` 等扩展字段会 hard error。
- **结论**：不能因为规范外字段警告就直接删除（会破坏本仓库手动调用契约与 Claude Code/当前 OpenCode 的行为）；应把“宿主本地策略字段”和“可上传/可移植发布包”分开：本地/支持该字段的宿主保留；面向 claude.ai/Skills API 的发布构建产出一份剥离扩展字段的副本，并在文档标注其无法强制手动调用。验证：本地目标宿主做自动调用负向测试；剥离版用 `package_skill.py` 或等价校验器验证不再报 frontmatter error。

### 3.4 Codex `agents/openai.yaml` 现状

本地 `agents/openai.yaml:1-5`：

```yaml
interface:
  display_name: "Agent Orch"
  short_description: "主工作流调度：上下文干净 + 无冲突并发"
policy:
  allow_implicit_invocation: false
```

对照 OpenAI Codex 官方样例 [`openai_yaml.md` @ `f8cc658`](https://github.com/openai/codex/blob/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/skills/src/assets/samples/skill-creator/references/openai_yaml.md)（访问 2026-12-25，raw 抓取成功）：所有字符串值加引号、键不加引号；`interface.short_description` 为面向人的短 UI 文案，样例文档给出 `25–64 chars` 范围；`policy.allow_implicit_invocation` 样例值为 `true`。本文件的键/引号格式正确，`allow_implicit_invocation: false` 与仓库的手动调用约定一致；但 `short_description` 实测为 20 个字符，低于样例的 25–64 建议范围。`check-skills.mjs:171-176` 只检查非空，不检查长度；Codex 是否强制校验该范围未能在本环境确认（官方 docs 403），建议对齐。

可改为 25–64 字符的示例（32 字符）：

```yaml
interface:
  display_name: "Agent Orch"
  short_description: "主工作流多代理调度：保持上下文干净、规避冲突并滚动并发派发子代理"
```

## 4. 宿主机制对照与可执行性

来源口径：OpenCode 官方在线页与固定 commit `c2055e4` 的 mdx 源码；Claude Code 官方在线 docs（2026-12-25 抓取）；Codex 官方 Skills/Subagents 页面在本环境 403，仅使用固定 commit `f8cc658` 的仓库样例/源码作有限证据（详见 §8、§9）。

### 4.1 能力矩阵

| 维度 | OpenCode（固定文档 `c2055e4`） | Claude Code（官方 docs，2026-12-25） | Codex（docs 403；源码有限证据） |
|---|---|---|---|
| 调用与并发 | `subagent` 工具接收 agent 类型/描述/完整 prompt，立即返回 `sessionID`；`execute` 的 Code Mode 支持并行工具调用 | Agent 工具可并行发起多个 subagent；并发上限与机器内存相关（v2.1.349+ 默认按内存） | 源码存在 multi-agent handlers 与 `multi_agent_v1` namespace；配置有 `multi_agent.max_concurrent_threads_per_session`；精确调用协议未从官方文档确认 |
| 后台与回传 | 子代理始终后台；child 空闲及后续工作后父代理收到 `<subagent>` 消息，可结束 turn 或继续；用同一 `sessionID` 续跑 | 后台运行并在后续 turn 收完成通知；可 resume/SendMessage | 源码有 spawn/wait/send_input/resume/close handlers 与 agent 状态枚举；投递语义未确认 |
| 嵌套限制 | 文档：subagent-mode agents 可用，**默认嵌套深度 1**；内置 `general` 不能再启动 subagent；父代理可用 `subagent` 权限限制可启动的 agent | 默认可嵌套到主对话下 **3 层**；`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` 可调，设 `1` 关闭嵌套；达到上限时收回 Agent 工具（fork 例外） | 源码配置：V1 有 `max_depth`（V2 忽略）；默认深度与实际 V2 行为未确认 |
| 上下文隔离 | 官方文档称为新 child session（新鲜上下文） | subagent 独立会话；skill 的 `context: fork` 明确在**不继承会话历史**的新 subagent 中执行；可预加载 skills（最多前 32 个） | 源码存在 `fork_mode`；默认是否继承历史、与简报机制的兼容性未确认 |
| 工作区/worktree | 提供 `worktree_create/list/remove` 工具（`opencode` namespace）；不是每个 subagent 自动隔离 | subagent 可设 `isolation: worktree`（临时 git worktree；默认基于默认分支而非父 HEAD，无改动自动清理；不消除合并冲突）；后台 subagent 工具集更窄 | 仓库树可见 `.worktreeinclude` 等痕迹，但隔离/基线语义未核实 |
| 权限/工具限制 | 可通过 `subagent` 权限控制可启动的 agent 类型；child 使用自身权限；`worktree_remove` 需 edit 权限，force 可丢弃未提交改动 | 自定义 subagent 支持 `tools`/`disallowedTools`、`permissionMode`、`hooks`、`background` 等；后台 agent 工具集收窄；移除 `Agent` 工具或深度限制可阻止再派生 | 权限/工具限制未从官方文档确认 |
| 手动调用与元数据 | 当前 docs 承认 `disable-model-invocation`；文档称显式 ID 可加载隐藏技能 | 支持 `disable-model-invocation`；但 claude.ai/Skills API/打包仅接受规范六字段 | `openai.yaml` 样例支持 `policy.allow_implicit_invocation`；语义与长度限制只由样例推断 |
| 与 `agent-orch` 的总体吻合度 | **高（文档层面）**：fresh child、后台、`sessionID`、并行 `execute` 与滚动台账直接对应；但需复测 1.19.5 字段行为与深度回退值 | **中高**：原语足够，但需要显式配置才能强制“子代理不得再派发”、固定 worktree 基线，并把宿主状态映射进 ledger | **未证实**：没有足够官方文档证明可直接按现有流程执行；需按目标二进制实测 |

补充证据（引用与定位）：

- OpenCode：规范来源页 `https://opencode.ai/docs/skills/`、`/docs/agents/`、`/docs/tools/`（固定 commit 源码见 §8）；其中 `agents.mdx` 写明 agent 模式 `primary`/`subagent`/`all`、内置 `general` 为 subagent 且不能再派发、权限最后匹配生效且 action 为 `subagent`；`tools.mdx` 写明 `subagent` 参数/返回值、后台与续跑、默认嵌套深度 1，以及 `execute` 并行与 worktree 工具。固定 commit `c2055e4` 的 `packages/core/src/session/subagent-depth.ts` 出现 `subagent_depth ?? 2`，与文档“默认 1”的口径需要目标版本实测确认。
- Claude Code：`https://code.claude.com/docs/en/skills` 与 `https://code.claude.com/docs/en/sub-agents`（缓存抓取行号见 §8）。`sub-agents` 文档说明默认 3 层嵌套、环境变量调节、`isolation: worktree` 默认基于默认分支、背景 subagent 工具集更窄、`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` 可关闭嵌套、Agent 工具限制等；`skills` 文档给出扩展 frontmatter 表与六字段上传限制。
- Codex：`codex-rs/core/config.schema.json:68-78` 在固定 commit `f8cc658` 写明 `max_concurrent_threads_per_session` 与 V1 `max_depth`（“Ignored by V2”）；`codex-rs/core/src/agent/status.rs` 出现 `PendingInit`/`Running`/`Completed`/`Errored`/`Interrupted`/`Shutdown` 等状态；这些是源码观察，不等于官方 Skills 流程文档。

### 4.2 与 agent-orch 规则逐项核对

| `agent-orch` 规则/需求 | 宿主事实 | 差距与建议 |
|---|---|---|
| 子代理使用全新上下文、只靠简报获得信息 | OpenCode 新 child session；Claude Code `context: fork` 明确不继承历史；Codex 默认未证 | OpenCode/Claude Code 的相应入口可用；对普通 Claude Code 自定义 subagent 与 Codex 仍需按目标版本确认是否继承历史；若宿主会继承，必须用显式新会话/派发参数或简报隔离 |
| 子代理不得再派发（含 reviewer/helper） | OpenCode 默认深度 1 且 `general` 不能再派发，但源码回退值与版本行为需测；Claude Code 默认允许 3 层；Codex 未证 | 不能只靠 prompt 约束。OpenCode 用权限/深度配置复核；Claude Code 用 `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` 或从 worker 的 `tools`/`disallowedTools` 移除 `Agent`；Codex 在验证前不要把“不能再派发”当作平台保证 |
| 同一条消息/`execute` 并发派发 | OpenCode `execute` 可并行；Claude Code 可并行 Agent 调用；Codex 有并发线程配置但入口未证 | 在 `references/` 增加宿主适配表；每个子代理调用前先写 `in_progress` + `session_id:null`，返回后补 `session_id`；等待用宿主通知而非轮询 |
| `worktree:<id>` 共享资源令牌与真实工作区一致 | OpenCode/Claude Code 有 worktree 能力，但 `orchestrator.mjs` 不会创建、校验或合并 worktree；Claude Code `isolation: worktree` 默认基线不是父 HEAD | 脚本只能做静态串行化，不能宣称隔离已发生。派发简报须明确基线 commit、分支和合并顺序；集成仍由另派的子代理完成；不要用同一 worktree 令牌给本可并行的任务 |
| 6 状态 ledger 映射宿主生命周期 | 各宿主原生状态/事件不同（例如 Codex 的 AgentStatus、OpenCode 的 child session 空闲消息、Claude Code 的后台通知/可恢复会话） | ledger 是调度者工作流状态，不是宿主状态镜像；在文档中定义“宿主动作 → ledger 更新 → 验收动作”的映射，不由脚本自动推断宿主状态 |
| 手动调用 | Claude Code 与当前 OpenCode docs 支持；OpenCode 1.19.5 实测冲突；Codex 仅样例 | 固定支持版本并做显式调用/自动调用负向测试；保留本仓库 `disable-model-invocation` 的同时，为可移植发布构建剥离扩展字段 |

可执行映射示例（建议写入宿主适配文档）：

```text
调度前: upsert-task {"id":"T1","status":"in_progress","session_id":null}
并行派发: 在同一 execute / 同一条消息中调用子代理（带 briefs/T1.md 指针）
返回后: upsert-task {"id":"T1","session_id":"<host session id>"}
收到结果: 主代理读 verify 输出与产物 -> 更新 done/blocked 等 -> 重跑 preflight
```

宿主适配示例（Claude Code worker 禁止再派发）：

```text
自定义 worker 子代理：不授予 Agent 工具（只给 Read/Grep/Glob/Edit/Write/Bash 等完成任务所需工具）
或：CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1（按目标版本实测）
若使用 isolation: worktree：在简报中写明基线 ref 与集成顺序，因为其默认基线不是父 HEAD
```

## 5. 脚本、参考文档与 checker 工程缺口

### 5.1 缺口清单

| 编号 | 优先级 | 观察与一手证据 | 影响 |
|---|---|---|---|
| F1 | P0 | `report --out` 只校验解析后的路径在 `taskDir` 内，`orchestrator.mjs:1218-1225`；因此 `--out ledger.json` 可覆盖唯一权威台账，`--out briefs/x.md` 等也违反根目录约定（`SKILL.md:78`、`references/scripts.md:33,178-179`）；`writeTextFile` 为直接 `writeFileSync`（`:153-156`） | 误操作可造成台账永久丢失；约定与实现不一致 |
| F2 | P0 | `init` 先 `mkdirSync(taskRoot)`（`:856`）、创建子目录（`:885-888`）、写 task-root `.gitignore` 与 ledger（`:890-902`），之后才写 repo ignore/校验 `NOT_IGNORED`/`TASK_ROOT_TRACKED`（`:907-917`）；失败无回滚 | 合法失败会留下半成品任务目录、ledger 与已修改的 ignore 条目 |
| F3 | P0 | `upsert-task` 无锁读改写 ledger（`:1013-1062`）；`writeLedger` 临时文件+rename 只保证单次写入不撕裂，不保证跨进程 read-modify-write 原子（`:520-526`）；`appendLineIfMissing` 整文件读后直接写（`:158-175`）；`dirName` exists 检查与 `mkdirSync` 非独占（`:878-888`） | 并发 `upsert-task` 丢任务；并发 init 写坏同一目录/丢 exclude 行；与“唯一权威台账”目标冲突 |
| F4 | P1 | 新任务仅强制 `id`+`goal`（`:1048-1049`）；`acceptance` 默认空串、`verify_commands` 默认空数组（`:391-392`），不强制非空或含快速静态检查；`artifacts` 用 `normalizeStringArray` 未传 `paths:true`（`:377`），可存绝对路径或 `..`；`shared_resources` 只 trim/lower/dedupe（`:349-353`） | 文档宣称的验收/验证门槛与相对路径契约没有机械保障；台账可存不安全产物路径与非规范令牌 |
| F5 | P1 | 状态只做枚举校验（`:13`、`:334-338`），不限制迁移；`validateStoredTask`（`:400-412`）不检查 `done`/`blocked` 不变量；`blocker` 可空、已完成任务可被任意改写 | 无法防止跳过流程、伪造完成、阻塞无原因、状态倒退等台账污染 |
| F6 | P1 | `forbidden` 只被存储/规范化（`:346-348`、`:389`），全脚本其他位置未使用（grep 确认仅 4 处）；preflight（`:619-813`）只检查 `write_scope` 与 `shared_resources`，报告（`:1123-1204`）也不展示 `forbidden` | 文档中的禁止触碰范围没有冲突/自检/验收效果；`write_scope` 与自身 `forbidden` 重叠也不会提示 |
| F7 | P1 | `check-skills.mjs` 是手写极简 YAML：拒绝 block scalar（`:29-31`），只支持一层嵌套（`:77-79`），键仅 `[A-Za-z0-9_-]+`（`:46,65`），flow list 被当作字符串；只校验 name/description/disable-model-invocation 与 openai.yaml 非空字段（`:124-177`）；不查 `metadata` 类型、引用文件存在、README 版本同步、openai `short_description` 长度、报告 digest；仓库无测试套件 | `check-skills` 通过不代表规范合规、链接有效、版本一致或已重新评测；`metadata.tags` 与 20 字符短描述漏检 |
| F8 | P1 | 宿主硬约束缺位：脚本/文档只声明“worker 不得再派发”与 worktree 规则，不调用宿主权限/深度；OpenCode 1.19.5 vs 当前 docs 的字段冲突未消解；Codex 官方 docs 403 且未经实测；`disable-model-invocation` 在可移植打包中会失败 | 规则可能只在 prompt 层面存在；跨宿主可执行性不一致，发布包可能被 claude.ai/API 拒绝 |
| F9 | P2 | `computePreflight` 用最长路径分层后取最大层宽作为 `max_parallel`（`:728-749`），文档称“理论上限”（`scripts.md:147`）；一般 DAG 的层宽可能低于实际最大并发（反例：`A→B`、`A→C`、`D` 独立：层宽 2，但 A 完成后 B、C、D 可同时运行 3）；`batches` 仅建议、非屏障可部分缓解。`--date` 只验 `/^\d{8}$/`（`:839-841`），可接受 `20269999`；`validateLedgerObject` 不校验 `date` 与 `preflight` 结构 | 并发统计/展示可能低估实际可并行度；无效日期与手改/过期 preflight 可进入 ledger |
| F10 | P2 | `SKILL.md:7` 的 `tags` 类型、20 字符 `short_description` 与 `SKILL.md` 的 CJK 加权长度（见 §3）；`SKILL.md` 多处重复原则/流程说明，占用宿主读取预算；描述触发信息在末尾（见 §3.2） | 规范严格实现或部分宿主列表/读取上限下体验下降；可发现性评分被扣分 |

### 5.2 补充说明（`orchestrator.mjs` 契约与文档）

- **范围重叠算法是保守前缀判定**：`scopeSegments`（`:539-553`）在遇到首个含 `*?[]` 的段时停止，只保留此前字面前缀；`scopesOverlap`（`:555-568`）若任一方前缀为空则直接视为重叠。这使 `**/*.ts`、`src/*.ts` 等会保守串行化（`references/scripts.md:132` 已说明“保守前缀”），不是数据损坏，但应在测试中固定行为，并在文档中提示通配写法可能降低并发。
- **`upsert-task` 允许暂时挂起引用**：`:1013-1016` 以 `checkRefs:false, checkCycles:false` 读取，新增任务可引用稍后登记的任务，依赖存在性与无环由 `validate`/`preflight` 兜底（`references/scripts.md:134`）。这是有意设计；所有后续 `preflight` 用完整校验，符合文档，但应在测试中覆盖“挂起引用被 preflight 捕获”。
- **报告/`preflight` 新鲜度**：`upsert-task` 会删除 `ledger.preflight`（`:1061`），`preflight` 重新写入（`:1087-1100`），这是正确方向；但 `validateLedgerObject` 对 `preflight` 的内容结构没有校验，`report` 直接信任已存字段（`:1128-1189`）。手改或损坏的 `preflight` 可通过 `validate`，建议补 schema 校验。
- **文档与实现不一致处**：`references/scripts.md:178-179` 明确 `--out` 只能写任务目录内只读视图并称“根唯一允许可选文件”，但实现允许任意子路径甚至 `ledger.json`；`references/scripts.md:131` 要求 `verify_commands` 至少一项格式/静态检查，但脚本不校验；`references/conflict-and-batches.md:21` 称 `artifacts` 为相对路径数组，但脚本按普通字符串处理。修复时应同步文档与契约测试。

## 6. 现有 SkillEvaluator 报告解读与重测计划

### 6.1 `skillevaluator-quality.json`

| 字段 | 值 |
|---|---|
| 生成时间 | `2026-12-21T13:15:28.010386+00:00` |
| 结果 | `overall_passed=true`、`overall_status="passed"`、97.5 / A |
| 维度 | correctness 100、discoverability 90、reliability 100、efficiency 100 |
| 指标 | `total_tokens=2070`（characters/4）、frontmatter 64、instructions 2003、script_count 1、has_examples/error_handling/scripts=true、has_instructions=false |
| 唯一 low 发现 | `quality_discoverability`：“Description doesn't mention WHEN to use this skill”，扣 10 |
| 发布状态 | `publication_status="incomplete"`；报告自身列出未覆盖的必需 Tier 1 检查、缺少 Tier 2 证据、Tier 3 未运行 |
| digest | `sha256:59ec4d56364efd2a6f630f040e8a513508d0ec2b95d79e438fd744f67fd1490c`（`skill-evaluator-source-tree/2`） |

结论：97.5 A 仅说明质量维度评价较好，不能覆盖发布完整性；`has_instructions=false` 与实际存在 `## Instructions`（`SKILL.md:47`）矛盾，是评分器启发式或统计口径问题，复核时记录即可，不建议改标题规避。

### 6.2 `skillevaluator-tier1.json`

| 字段 | 值 |
|---|---|
| 生成时间 | `2026-12-21T13:16:43.515917+00:00` |
| 结果 | `overall_status="failed"`、`overall_passed=false`、`publication_status="incomplete"` |
| 计数 | `total_errors=19`、`total_warnings=16`；severity `high=18`、`low=7`、`info=6`、`critical=0`；去重后 `unique_findings=14` |
| 语义版本校验 | 记录 `Valid semantic version: 2.1.1`（`reports/skillevaluator-tier1.json:973-984`） |
| digest | 与质量报告相同 `sha256:59ec4d56...`；两报告均早于当前未提交 `0.1.1` 改动 |
| 高优先级项 | 18 个 high 全部为 SkillSpector `AE1`：`scripts/orchestrator.mjs` `was not completely inspected (partial)`，`static_parse_limit (static_patterns_tool_misuse)`，目标行 109–1281；唯一 high finding 重复 18 次 |
| 未完成项 | `incomplete_scans` 含 `skillspector`；`workflow.stages.llm.status=skipped`（`--no-llm`）；Tier 3 为 `not_run`；`benchmark_policy.tier2_required=true`、`tier3_required=true` |

**对 AE1 的判断**：这是扫描器明确声明的“静态解析受限，未能完整检查”，不是已确认的代码执行漏洞，也不是恶意规避证据。不能简单忽略：它使 Security Scan validator 失败并令发布 incomplete；应升级/复测 SkillSpector、复核 `orchestrator.mjs:109-1281` 中触发解析限制的表达式，必要时留下“已复核/误报”证据或把脚本拆成更小模块看是否改变解析结果，但不要为了绕过扫描器盲目改写。

**tier1 harness 要点**（`harness_compatibility`）：

- Claude Code（verified 2.1.316）与 OpenAI Codex CLI（0.166.0）报告 `status: loads`、无 finding；这是 harness 加载检查，不等于本报告要求的并发/嵌套/权限行为已端到端验证。
- OpenCode（verified 1.19.5）：缓存过期需重启；`disable-model-invocation` 被忽略，模型仍能自动使用（与当前官方 docs 冲突）。
- OpenClaw（2026.10.9）：`SKILL.md` 按 CJK 计为 17,349 字符，超过该配置读取上限；另有同名技能在 `~/.agents/skills/agent-orch` 的重复安装提示。
- Hermes：技能列表只显示 description 前约 60 字符，触发语不在其中；`agents/` 不在其列出的引用目录（`references/`、`templates/`、`assets/`、`scripts/`）中，模型只有看到 SKILL.md 路径才会发现；`disable-model-invocation` 被忽略。
- pi（1.6.0）：把技能从模型可见列表隐藏，仅用户可加载；Copilot CLI：新技能需 `/skills reload` 或重启。
- Tier1 总计 18 high、7 low、6 info；其中 Harness Compatibility 贡献 4 low、5 info（另有 schema low/info）。它们属于端口兼容性提示，不替代本报告的宿主实测。

### 6.3 重测计划（按顺序）

1. **冻结候选**：按 §7 P0-4 确定版本并提交；打 tag；确认 `git status --porcelain` 为空，记录 commit SHA 与 `SKILL.md` 的摘要。当前 `0.1.1` 工作区修改与旧报告均不能作为候选证据。
2. **先跑本地机械检查**：`node scripts/check-skills.mjs` + 新增单测/集成测试；把 `check-skills` 通过、测试结果、版本/README sync 一起存档。
3. **重跑 SkillEvaluator Tier 1**：记录实际命令、工具版本与手改补丁状态；确认输入是候选 commit/tag。对 AE1 做分诊：更新扫描器/调整模块化/记录误报或接受风险（含具体 `orchestrator.mjs:109-1281` 复核理由），重新确认 `Security Scan` 和 publication 状态。
4. **补齐 Tier2/Tier3**：当前报告明确 `tier2_required=true`、`tier3_required=true`，且 Tier 3 `not_run`；按项目要求补跑，保存带版本/digest 的证据。只有新报告达到项目发布门槛（或明确记录豁免）后才可把 `reports/` 纳入发布说明。
5. **宿主实测矩阵**：最少覆盖 OpenCode（记录实际版本，验证字段与嵌套）、Claude Code（记录版本，验证 worker 禁止再派发与 worktree 基线）、Codex（若支持目标发布；官方 docs 403 情况下用真实二进制试跑）；每项记录显式调用/自动触发负向测试、并发、状态映射。通过标准：`reports/` 的版本/digest 与 tag 一致，`publication_status` 无意外 incomplete，`check-skills` 与测试全绿，且宿主实测有证据。

## 7. 调整方向（按优先级排序）

### P0-1 收口 `report --out`，防止覆盖台账或任意落盘

- **改什么**：只允许省略 `--out` 或输出到任务根 `summary.md`；拒绝 `ledger.json`、子目录路径与符号链接目标；`summary.md` 改为原子写入。
- **为什么**：当前只做词法路径包含检查（`orchestrator.mjs:1218-1225`），`--out ledger.json` 会把唯一权威台账替换成 Markdown；`writeTextFile` 直接覆盖也可能留下半截文件（`:153-156`）。
- **怎么改（示例）**：

```js
// report: 仅接受 ./summary.md（规范化后等于 summary.md），否则 usage error
if (opts.out !== undefined) {
  const rel = path.posix.normalize(toPosix(opts.out)).replace(/^\.\//, '');
  if (rel !== 'summary.md') throw usageError('--out only allows summary.md');
}
// 校验目标不是 symlink；写 taskDir/.summary.md.tmp-<pid> 后 rename 覆盖 summary.md
```

- **验证方式**：CLI 测试 `--out ledger.json`、`--out briefs/a.md`、`--out ../escape` 均非 0 且不修改任何文件；`--out summary.md` 成功且 `ledger.json` 字节不变；模拟写入中断只留下临时文件或原文件。

### P0-2 让 `init` 失败不留下半成品或污染忽略规则

- **改什么**：先完成可验证的前置检查，再以事务方式创建任务目录和写入忽略/ledger；任何一步失败时回滚本次创建的目录、文件与 ignore 行。
- **为什么**：`init` 在 `:856` 就建任务根、`:885-888` 建子目录、`:890-902` 写 `.gitignore`/ledger，直到 `:907-917` 才检查忽略与已跟踪文件；`NOT_IGNORED` 或竞态下的 `TASK_ROOT_TRACKED` 会把半成品留在仓库里，可能误导后续派发与排查。
- **怎么改（示例）**：

```js
const taskDir = reserveUniqueTaskDir(taskRoot, `${date}-${slug}`); // mkdirSync 非 recursive，遇 EEXIST 递增后缀
let appendedIgnoreLine = false;
try {
  // 写子目录与 ledger
  const ignoreResult = ensureRepoIgnore(repoRoot, relTaskRoot);
  appendedIgnoreLine = ignoreResult.changed;
  if (!checkIgnored(repoRoot, relTaskDir)) throw validationError('NOT_IGNORED', ...);
  if (trackedFilesUnder(repoRoot, relTaskRoot).length) throw validationError('TASK_ROOT_TRACKED', ...);
} catch (err) {
  if (appendedIgnoreLine) rollbackOwnIgnoreLine(...); // 仅删除本次新增且未被改动的行
  fs.rmSync(taskDir, { recursive: true, force: true });
  throw err;
}
```

- **验证方式**：通过故障注入/只读权限制造 ignore 写入失败、`NOT_IGNORED`、校验后的 `TASK_ROOT_TRACKED`；断言没有新任务目录残留、ledger 未残留、`.git/info/exclude`/`.gitignore` 字节与调用前一致；成功后忽略规则仍正确。

### P0-3 为 ledger、ignore 与同 slug 初始化加并发互斥

- **改什么**：对 `ledger.json` 的读改写加跨进程锁（超时/过期策略明确）；`appendLineIfMissing` 同样加锁并原子替换；`init` 用独占目录创建解决同 slug 竞争。
- **为什么**：当前 `upsert-task` 在 `:1013` 读取、`:1062` 写回，两个进程会 last-write-wins；`writeLedger` 的 rename 只保证单次文件不撕裂，不是事务；`appendLineIfMissing` 整文件读后写会丢失并发行（`:158-175`）；两个 `init` 可能同时选中同一个 `date-slug` 目录（`:878-888`）。这会破坏“`ledger.json` 是唯一权威台账”。
- **怎么改（示例）**：

```js
// 任务级锁：O_EXCL 创建，重试到超时；finally 中关闭并删除
const lockPath = path.join(taskDir, '.ledger.lock');
await acquireLock(lockPath, { timeoutMs: 5000, staleMs: 30000 });
try {
  const ledger = readLedger(taskDir, { checkRefs: false, checkCycles: false });
  // mutate
  writeLedger(taskDir, ledger); // 临时文件 + rename
} finally {
  releaseLock(lockPath);
}
// init: fs.mkdirSync(candidate)（不带 recursive）；EEXIST 时尝试 -2/-3
```

- **验证方式**：并行启动 20 个进程分别 upsert 不同任务，最终 `tasks` 全部存在且计数正确；并行 `init --slug same` 产生互不冲突的 `-2/-3` 目录且每个 ledger 完整；并行更新不同任务根时 `.git/info/exclude` 同时保留所有条目；锁超时/进程退出后不会永久死锁。

### P0-4 确定并冻结版本基线，重生成与版本一致的评测报告

- **改什么**：二选一确定版本（首次公开重置 `0.1.1` 并补 CHANGELOG+tag，或延续 `2.x` 升到 `2.1.2`/`3.0.0`）；提交变更后重新生成质量/Tier1 报告，旧报告不得作为新版本证据。
- **为什么**：当前 `0.1.1` 仅存在于未提交工作区，`HEAD` 和报告还是 `2.1.1`；没有 tag/CHANGELOG（`SKILL.md:6`、`README.md:28` 与报告 digest）。若被语义版本消费者引用，降级会造成更新不可达；旧 digest 报告失效。
- **怎么改（示例）**：见 §2.3 的方案 A/B；在 `CHANGELOG.md` 写清版本意图；提交后用该提交重新跑 SkillEvaluator，并让报告产物带有 `generated_at`、`skill_digest`、目标版本/tag 关联。
- **验证方式**：tag 指向干净候选提交；`SKILL.md:6`、`README.md:28`、CHANGELOG、tag、新报告版本五者一致；`git diff` 无未提交发布修改；报告生成时间晚于候选提交时间，digest 对应该提交。

### P1-1 补齐任务字段的机械校验并同步文档

- **改什么**：新增任务要求非空 `acceptance` 与至少一条 `verify_commands`（并至少一项快速格式/静态检查，或给出明确可配置检查）；`artifacts` 按相对路径校验并去重；`shared_resources` 校验为规范化的无空白 token；对历史 ledger 做兼容迁移或只在新增/变更时强制。
- **为什么**：`SKILL.md:62,113`、`references/scripts.md:131`、`references/conflict-and-batches.md:21,71` 规定了验收、验证和相对产物路径，但脚本在 `:355-363`、`:376-378`、`:1048-1049` 未执行这些约束；空验收/验证会使主代理失去客观验收依据。
- **怎么改（示例）**：

```js
if (!patch.goal || !patch.goal.trim()) throw validationError('INVALID_TASK', 'goal required');
if (!patch.acceptance || !patch.acceptance.trim()) throw validationError('INVALID_TASK', 'acceptance required');
if (!Array.isArray(patch.verify_commands) || patch.verify_commands.length === 0) {
  throw validationError('INVALID_TASK', 'verify_commands requires at least one command');
}
patch.artifacts = normalizeStringArray(payload.artifacts, 'artifacts', { paths: true, unique: true });
// shared_resources: 拒绝空白/控制字符，保留小写与去重，并同步文档 token 语法
```

- **验证方式**：fixture 测试满足/不满足字段的新任务、绝对路径/`..` 的 `artifacts`、带空白/大写/重复的 `shared_resources` 均得到预期结果；更新已有 `inputs/*.json` 的兼容说明；文档声称的每条规则都有至少一个失败用例。

### P1-2 设计并执行任务状态机，处理 `forbidden` 的语义

- **改什么**：在 `references/` 写明合法迁移并写进 `upsert-task` 校验（例如 `pending→in_progress|blocked`、`in_progress→done|done_with_concerns|needs_context|blocked`、重派/升级规则、终态冻结或显式重开）；`blocked` 必须有 `blocker`；`in_progress` 允许派发前 `session_id:null`，派发后校验格式（宿主持有字符串）；对 `forbidden` 至少校验与本任务 `write_scope` 不重叠、在简报与报告中展示，并在跨任务写入范围触及禁止范围时给出警告/冲突策略。
- **为什么**：当前任意状态可跳转（`:334-338`），`done`/`blocked` 无字段不变量；`forbidden` 仅存不用（`:346-348`），`README.md:79` 与 `references/conflict-and-batches.md:14,69` 却把它作为边界规则。
- **怎么改（示例）**：

```js
const ALLOWED = {
  pending: new Set(['in_progress', 'blocked']),
  in_progress: new Set(['done', 'done_with_concerns', 'needs_context', 'blocked']),
  needs_context: new Set(['pending', 'in_progress', 'blocked']),
  blocked: new Set(['pending', 'in_progress', 'blocked']),
  done: new Set([]),
  done_with_concerns: new Set([]),
};
// upsert 时: 校验 prev -> next；blocked 必须带非空 blocker；从终态变更需显式 reopen 并记录原因/retries
```

- **验证方式**：表驱动测试所有合法/非法迁移；`blocked` 无 blocker、`done` 后伪造修改、`pending→done` 均应失败；`forbidden` 与 `write_scope` 重叠或跨任务触及时给出预期错误/警告；报告展示 forbidden。

### P1-3 增加宿主硬约束与版本适配，分离可移植发布包

- **改什么**：新增宿主适配说明（OpenCode/Claude Code/Codex 的调用、并发、嵌套、worktree、状态映射）；在工作流前置条件中要求通过宿主权限/深度配置实现“worker 不得再派发”，而不是只靠简报；明确 `worktree` 基线 ref 与集成规则；明确 `disable-model-invocation` 的本地/可移植两种交付形态。
- **为什么**：OpenCode 与 Claude Code 的机制证明原语存在，但 Claude Code 默认允许 3 层嵌套；Codex 缺官方文档证据；OpenCode 字段行为报告与当前文档冲突；可移植 claude.ai/API 打包对规范外字段 hard error（见 §3.3、§4）。只靠 prompt 约束无法防止 worker 递归派发。
- **怎么改（示例）**：

```text
OpenCode: 在同一 execute 中并行 subagent；返回 sessionID 后立即写 ledger；
         启动前确认目标版本实际嵌套深度与 disable-model-invocation 行为（1.19.5 报告 vs docs）
Claude Code: worker 子代理 tools 移除 Agent；或 CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1；
             worktree 任务在 brief 写死基线 ref，并另派集成子代理合并
Codex: 仅作为待验证目标；用真实二进制测试 openai.yaml 手动策略、并发与嵌套后再写入支持矩阵
发布: 本地技能保留 disable-model-invocation；可移植包在构建时剥离该字段并注明不能强制手动调用
```

- **验证方式**：对每个目标宿主记录版本、配置与结果；负向测试“隐式自动调用”应不触发（或如实记录不支持）；让 worker 尝试派生子代理应失败/被权限拒绝；worktree 任务的基线/合并结果可复现；剥离版通过 claude.ai/Skills API/`package_skill.py` 的字段校验。

### P1-4 补强 `check-skills.mjs`、元数据合规与自动化测试

- **改什么**：修正 `metadata.tags` 为字符串（或移出 metadata）；将 `openai.yaml` `short_description` 调至 25–64 字符并在 checker 校验；给 checker 增加范围/类型/链接/版本同步/报告新鲜度检查；对不支持的 YAML 特性明确报错而非静默当字符串；为 `orchestrator.mjs` 增加单元/集成测试。
- **为什么**：`check-skills.mjs` 目前是子集解析器（`:29-31`、`:77-79`、`:46,65`），会漏掉数组进入 metadata、20 字符短描述、断链、README 版本不同步、报告过期；仓库无测试套件，P0/P1 回归无法防护。
- **怎么改（示例）**：

```js
// checker 新增（示意，按仓库工具链选择真实 YAML parser 或显式限定子集）
assertStringMap(frontmatter.metadata, 'metadata'); // 或拒绝 flow list/数组
assertLength(openai.interface.short_description, 25, 64);
assertEqual(readReadmeVersion(), frontmatter.metadata.version);
assertLinksExist(skillDir, text); // references/、scripts/ 等相对链接
assertReportsMatchDigest(reportDigest, gitCommit); // 发布模式启用
```

```js
// package.json 或直接 node --test：对 orchestrator 的纯函数/CLI 做回归
// 至少覆盖: report --out、init 回滚、并发 upsert、状态机、字段校验、max_parallel 反例
```

- **验证方式**：准备坏 fixture（flow-list tags、缺失/多余字段、坏链接、错误版本、过短 short_description、过期报告）逐项失败；全部修复后通过；`node --test`（或项目选定运行器）覆盖 F1–F9 的回归场景并接入 CI/提交前检查。

### P1-5 对现有评测证据分诊并补齐发布层级

- **改什么**：在干净版本上重跑 SkillEvaluator；对 SkillSpector `AE1` 逐项分诊（升级扫描器、复核 `orchestrator.mjs:109-1281`、必要时调整模块边界或记录接受风险）；补跑 Tier2/Tier3 与宿主实测矩阵。
- **为什么**：现有报告基于旧 `2.1.1` digest，`publication_status=incomplete`，Tier1 因 AE1 失败、Tier3 `not_run`；18 个 high 实际是同一 partial-scan finding 的重复，不能当作漏洞也不能当作“通过”。没有新证据无法安全发布。
- **怎么改（示例）**：记录一轮 `评估对象 = 提交/标签`，保存 `quality.json`/`tier1.json`/Tier2/Tier3 输出与 AE1 处理记录；对宿主矩阵每项保存版本、日期、通过/失败与产物路径。
- **验证方式**：新报告的 `version`/`skill_digest`/`generated_at` 对准候选；`publication_status` 达到项目要求（或保留清楚、经批准的缺口记录）；AE1 有可复核结论；宿主矩阵覆盖至少一个手动调用成功路径、隐式调用负向路径、worker 不能再次派发的证据。

### P2-1 精简 `SKILL.md` 长度并优化首屏描述

- **改什么**：在不删核心硬约束与高频 gotchas 的前提下，把重复原则、长示例/长表移到 `references/`；把 description 的“何时手动使用”前置到前约 60 字符；保留中文面向人风格，避免机械加入英文 `Use when...`。
- **为什么**：OpenClaw CJK×4 计数 17,349 超过默认约 15,000 读取预算（tier1 harness 报告）；Hermes 前 ~60 字符列表看不到当前触发语；SkillEvaluator discoverability 90 扣 10 分。另一方面规范 5,000 tokens/500 行是建议，不是硬上限，应按目标宿主预算而非单一分数裁剪。
- **怎么改（示例）**：将 `故障排查` 的罕见长条目、重复的实现细节合并进 `references/`，`SKILL.md` 只保留约束 + 指针；description 使用 §3.2 的中文前置示例；若保留 `README.md:42` 的“不写 Use when”规范，增加“但需在前 60 字符内写清使用场景”的补充。
- **验证方式**：记录裁剪前后原生字符数、CJK 加权 OpenClaw 字符数与 `--context-tokens` 配置读数；用前 60 字符截断检查触发场景可见；重跑 SkillEvaluator 与宿主加载测试；检查所有移到 references 的链接可达。

### P2-2 修正 preflight 并发口径、日期与已存 preflight 校验

- **改什么**：把 `max_parallel` 改为真实最大可并行度，或更名/文档化为“分层宽度/下界提示”并修正报告“最大并发”文案；`--date` 做真实日历校验；`validateLedgerObject` 校验 `ledger.date` 与 `preflight` 结构；固定 scope 重叠边界测试。
- **为什么**：`:728-749` 取最长路径分层宽度，存在 `A→B`、`A→C`、`D 独立` 反例（函数返回 2，实际可同时运行 B、C、D 共 3）；`:839-841` 接受 `20269999`；`validateLedgerObject`（`:454-498`）未检查 date/preflight，而报告直接展示已存 preflight。
- **怎么改（示例）**：若只做提示，文档改为“`max_parallel_hint` 为按依赖/冲突分层后的层宽启发式，低报可能发生；实际滚动派发按运行中上限 5 与最新 preflight 执行”；日期改为解析年/月/日后回写比较，非法日期返回 usage error；给已存 `preflight` 增加对象字段检查，过期/缺失时报告标注需重跑。
- **验证方式**：增加上述反例与 `src/auth` vs `src/auth/login.ts`、`src/auth` vs `src/auth2`、首段通配等边界测试；非法日期 fixture 全部拒绝；篡改 `preflight` 被 validate 捕获。

## 8. 参考来源

访问日期均为 **2026-12-25**；本地来源为当时工作区实际读取。

### 8.1 本地一手来源（路径相对 `F:\WorkSpace\skill`）

- `skills/agent-orch/SKILL.md:1-159`：frontmatter（`:1-9`，版本 `:6`，`disable-model-invocation` `:8`）、使用/手动调用（`:18-26`）、硬约束（`:37-45`）、Instructions（`:47-80`）、简报与失败处理（`:105-125`）、已知限制（`:137-143`）、故障排查（`:145-154`）、参考（`:156-159`）。
- `skills/agent-orch/scripts/orchestrator.mjs:1-1281`：常量与错误处理（`:10-60`）、写文件与 ignore（`:149-230`）、任务字段规范化（`:313-412`）、ledger 校验与持久化（`:454-526`）、范围重叠（`:539-568`）、preflight（`:582-813`）、init（`:815-976`）、ledger 命令（`:996-1073`）、报告（`:1117-1236`）、退出码（`:1260-1281`）。
- `skills/agent-orch/references/scripts.md:1-216`：命令契约与目录（`:3-39`）、init（`:41-88`）、字段默认值与校验说明（`:100-134`）、preflight（`:136-170`）、report 与 `--out` 说明（`:172-181`）。
- `skills/agent-orch/references/conflict-and-batches.md:1-116`：字段（`:5-21`）、冲突判定与 token 规范（`:23-41`）、滚动调度（`:43-55`）、上下文与简报（`:57-84`）、验收/汇报（`:86-116`）。
- `skills/agent-orch/agents/openai.yaml:1-5`：本地 Codex 界面元数据与 `policy.allow_implicit_invocation: false`。
- `README.md:20-134`：技能表及版本（`:24-28`）、手动调用规范（`:30-42`）、脚本契约（`:44-60`）、设计保障（`:62-88`）、目录与忽略约定（`:90-108`）、新增技能规范（`:123-130`）。
- `scripts/check-skills.mjs:1-213`：YAML 解析器（`:14-103`）、字段校验（`:105-178`）。
- `reports/skillevaluator-quality.json`（约 235–267 行含指标/发布状态/digest）；`reports/skillevaluator-tier1.json`（908–1006、2001–2105 行附近含 digest/版本/发布状态，具体 finding 对象见 `top_issues`、`harness_compatibility`、`results`）。
- `skills-lock.json:1-12`：仅用于确认 `reports/` 所在工作区的未跟踪状态/工具锁信息；不用于技能行为结论。
- 仓库状态与差异：`git log`（`3e9a24d`、`0a3f074`、`22eadc4` 等）、`git status --short`、`git diff -- README.md skills/agent-orch/SKILL.md`、`git tag --list`、`node scripts/check-skills.mjs` 的实际输出。

### 8.2 外部一手来源

| 来源 | 固定链接/版本 | 访问状态 |
|---|---|---|
| Agent Skills 规范 | https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/specification.mdx （repo main HEAD `83021e2be457a9b6679148719c1f6074f0ad975e`，2026-11-04） | 已抓取 |
| Agent Skills 最佳实践 | https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/skill-creation/best-practices.mdx | 已抓取 |
| Agent Skills 描述优化 | https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/skill-creation/optimizing-descriptions.mdx | 已抓取 |
| OpenCode 官方文档页 | https://opencode.ai/docs/skills/ 、https://opencode.ai/docs/agents/ 、https://opencode.ai/docs/tools/ | HTTP 200（2026-12-25） |
| OpenCode 文档源码（固定 commit） | https://github.com/anomalyco/opencode/blob/c2055e432b1d4cc260801b1969262d6938aba061/services/site/src/docs/content/skills.mdx ；`.../agents.mdx`；`.../tools.mdx`（repo `anomalyco/opencode`，commit 2026-12-25T02:03:06Z） | 已抓取 |
| OpenCode 嵌套深度源码 | https://github.com/anomalyco/opencode/blob/c2055e432b1d4cc260801b1969262d6938aba061/packages/core/src/session/subagent-depth.ts | 已抓取；观察到 `subagent_depth ?? 2` |
| Claude Code Skills 文档 | https://code.claude.com/docs/en/skills （2026-12-25 在线抓取，缓存约 1124 行） | 已抓取；页面无公开 commit，版本随时间可能变化 |
| Claude Code Subagents 文档 | https://code.claude.com/docs/en/sub-agents （2026-12-25 在线抓取，缓存约 1523 行） | 已抓取；页面无公开 commit，版本随时间可能变化 |
| OpenAI Codex `openai.yaml` 样例 | https://github.com/openai/codex/blob/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/skills/src/assets/samples/skill-creator/references/openai_yaml.md （repo HEAD `f8cc658d4616a071489aa0d2d67a04b57cb20412`；该路径最后变更 commit `85ce91a5b329f1e999eca87354e8b80e2ba74f3d`） | raw 已抓取 |
| OpenAI Codex 配置 schema（多代理并发/深度） | https://github.com/openai/codex/blob/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/core/config.schema.json#L68-L78 | 已抓取 |
| OpenAI Codex 多代理/状态源码（有限证据） | https://github.com/openai/codex/tree/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/core/src/tools/handlers/multi_agents ；`.../agent/status.rs`；`.../tools/handlers/multi_agents_spec.rs` | 已抓取部分文件；未做完整代码审计 |
| OpenAI Codex 官方 Skills/Subagents 页面 | https://developers.openai.com/codex/skills 、https://developers.openai.com/codex/subagents 、https://developers.openai.com/codex/concepts/subagents | **HTTP 403**，未取得官方文档正文 |

## 9. 不确定项与访问限制

1. **Codex 官方文档 403**：`developers.openai.com/codex/skills`、`/codex/subagents`、`/codex/concepts/subagents` 均返回 403。Codex 的工具名、调用参数、worktree/上下文继承、权限模型以及 `policy.allow_implicit_invocation` 的完整语义未从官方文档核实；本报告只把固定 commit 的 `openai_yaml.md` 样例、`config.schema.json` 与少量源码作为有限证据，不能据此断言 agent-orch 在 Codex 上可直接执行。
2. **Codex 源码正在演进**：固定 HEAD 已同时出现 V1/V2 multi-agent 路径，schema 明示 V1 `max_depth` 被 V2 忽略；本报告未验证任一 Codex 二进制行为，需用目标版本实测，不要仅按配置字段假定支持。
3. **OpenCode 版本/文档不一致**：当前官方 docs 明确承认 `disable-model-invocation`，而 tier1 报告基于 OpenCode 1.19.5 称字段被忽略；文档称默认嵌套深度 1，而固定 commit 源码 `subagent-depth.ts` 出现 `?? 2`。此外 report 还提示 OpenCode 缓存技能列表与正文、改后需重启。结论必须针对实际安装版本验证；本报告未运行 OpenCode 实测。
4. **Claude Code 文档无固定版本号**：在线 docs 为 2026-12-25 抓取值，不同 Claude Code 版本行为可能变化（例如 v2.1.349+ 的并发上限策略、环境变量名/默认嵌套层数）；tier1 报告是另一套版本验证（Claude Code 2.1.316）。本报告未运行 Claude Code 实测，`isolation: worktree` 的基线差异与实际合并流程仍需目标版本验证。
5. **报告已过期**：两份 `reports/*.json` 生成于 2026-12-21，基于 `2.1.1` 与 digest `sha256:59ec4d56...`，当前工作区是未提交 `0.1.1`。`publication_status=incomplete`，Tier2/Tier3 未完成，AE1 为扫描器 partial-scan 声明而非漏洞证明；本报告不把它们当作当前版本的发布证据。
6. **长度统计口径**：8,282 字符为普通 Unicode 字符计数，OpenClaw 的 17,349 是其按 CJK 每字符 4 或更多计出的读数；不同宿主/上下文配置下读取上限不同（tier1 给出的约 15,000 是特定部署建议值），必须按实际部署 `--context-tokens` 验证。`SkillEvaluator` 的 `total_tokens=2070` 是 characters/4 估算，也不是宿主精确 tokenizer 计数。
7. **评分器内部不一致**：质量报告 `has_instructions=false` 与实际 `## Instructions` 章节（`SKILL.md:47`）矛盾；这更像启发式字段/匹配问题，不应直接当作技能缺失章节。`metadata.tags` 的规范类型结论来自规范文本（string→string）与本地 YAML 事实（flow sequence），SkillEvaluator 的实现较宽容、未报该项；不同 Validator 结果可能不同。
8. **`openai.yaml` 长度指南的约束力**：25–64 字符来自 OpenAI Codex 样例 `openai_yaml.md` 的说明列表；Codex 运行时是否强校验未确认（官方 docs 403）。建议对齐，但不应把 20 字符描述描述成已证实的运行时故障。
9. **未做动态/宿主实测**：本次只做只读文件检查、`check-skills` 只读运行与外部文档/源码抓取；未运行 `orchestrator.mjs` 写入命令、未安装/启动任何宿主、未修改任何技能文件或仓库其他文件（仅新增本报告）。
