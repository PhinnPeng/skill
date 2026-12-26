# research Agent Skill 版本核查与可调整方向调研

- 调研日期：2026-12-25（UTC 约 2026-12-25T01:46Z）
- 调研对象：用户级安装副本 `C:\Users\Administrator\.agents\skills\research\`
- 上游仓库：`mattpocock/skills`（`skills/engineering/research/SKILL.md`）
- 说明：本报告只使用一手来源（上游 Git 仓库/API、官方规范与官方文档、本地技能文件与仓库文件）。上游链接尽量固定到 commit 或 tag；访问受限情况见文末。

## 1. 结论摘要

**版本一句话结论**：本地安装记录指向 `mattpocock/skills@fe3b143d813e0d9f0b22531e4e4c5f239745d643`（commit 日期 2026-11-30T22:42:01Z，`updatedAt` 2026-12-02T06:02:11.723Z）；该技能文件上游最后一次变更是 `7739eaed7f8f3915437a8def198a6d0d7206dbc7`（2026-10-29T10:24:04Z，PR #1341），已包含在最新发布标签 `v1.3.2`（2026-10-29）中；上游当前 `main` HEAD 为 `688f28b1fffc493a91d0d92f4a41ec1a8a853194`（2026-12-23T14:30:31Z），其 `skills/engineering/research/SKILL.md` 与本地内容完全相同（Git blob 均为 `ffc9eb8…`），**无 diff，本地不落后**。该技能没有独立版本号；仓库级插件版本是 `1.3.2`。

**上游更新能否解决当前问题**：不能。上游没有待同步的内容更新；本地与上游 HEAD 文本一致（仅本机 CRLF 行尾，文件 844 B；上游 Git blob 832 B）。上游已明确把“子代理递归派发”列为 out of scope（由宿主负责），且其文档页对 issue #530 的状态描述已过期。

**建议 Top 3（均为本地需要补强，按优先级）**：

1. **P0 — 拆分“调用者”和“执行者”职责，显式禁止递归，并给出可执行的宿主派发映射**。当前 “Spin up a **background agent**” 没有工具名、agent 类型或 worker 简报；“worker”看到同一段文字还可能再次派发（上游 issue #530 记录单次任务约 450k tokens 重复执行）。OpenCode 的 `subagent` 工具/`general` 已结构性阻止继续派发，但 Claude Code 的 `general-purpose` 仍可嵌套；需在本地补上 worker 简报与结构化限制（如 Claude Code `context: fork` + `disallowed-tools: Agent`，或自定义 subagent 禁用 Agent 工具）。
2. **P0 — 增加输出契约、引用格式、核验与冲突处理、仓库保存约定**。当前只有 “citing each claim's source” 一句；没有模板、引用粒度（固定 commit/访问日期）、来源门槛/失败回退、冲突或不确定项处理、命名与路径规则。上游自己的文档页也承认没有模板、没有 allowlist/domain gate/verification pass。
3. **P1 — 增加范围收窄与停止条件、失败回退，并收紧 `description`、补充溯源元数据**。上游文档承认“没有停止条件”，且当宿主规则禁止再委派时技能会静默不做事；同时本仓库 `scripts/check-skills.mjs` 要求所有技能手动调用（`disable-model-invocation: true` + `agents/openai.yaml` 的 `policy.allow_implicit_invocation: false`），直接收录上游版本会校验失败，需要本地约定与元数据。

## 2. 版本核查

### 2.1 本地安装事实

| 项目 | 值 | 依据 |
|---|---|---|
| 技能目录 | `C:\Users\Administrator\.agents\skills\research\` | 本地文件 |
| 技能文件 | `SKILL.md`，12 行，844 字节，CRLF，无 BOM；frontmatter 仅 `name: research` 与 `description`（238 字符）；正文 94 词、3 步 | 本地文件；[上游同名文件 @ HEAD](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/skills/engineering/research/SKILL.md) |
| Codex 元数据 | `agents/openai.yaml`，仅 `interface.display_name: "Research"`、`interface.short_description: "Research from high-trust sources"`（32 字符，在 OpenAI 样例 25–64 字符建议范围内；字符串带引号） | 本地文件；[OpenAI `openai.yaml` 字段说明 @ f8cc658](https://github.com/openai/codex/blob/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/skills/src/assets/samples/skill-creator/references/openai_yaml.md) |
| 显式版本号 | 无（`SKILL.md` 无 `version`，也无 `metadata.version`）；仓库级 `plugin.json` / `package.json` 版本为 `1.3.2` | [plugin.json @ HEAD](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.claude-plugin/plugin.json) |
| 本地文件时间 | `SKILL.md` 2026-12-02 14:01:57（本地时间，约 06:01Z）；与 lock `updatedAt` 06:02:11Z 基本吻合 | 本地文件系统 |

`C:\Users\Administrator\.agents\.skill-lock.json` 的 `skills.research` 字段：

| 字段 | 值 |
|---|---|
| `source` | `mattpocock/skills` |
| `sourceUrl` | `https://github.com/mattpocock/skills.git` |
| `sourceType` | `github` |
| `skillPath` | `skills/engineering/research/SKILL.md` |
| `pluginName` | `mattpocock-skills` |
| `commit` | `fe3b143d813e0d9f0b22531e4e4c5f239745d643`（2026-11-30T22:42:01Z，提交标题 `implement: commit before calling code-review (#1478)`，**不涉及 research 文件**） |
| `installedAt` | `2026-09-07T06:26:46.285Z` |
| `updatedAt` | `2026-12-02T06:02:11.723Z` |
| `skillFolderHash` | `2f8f36af48796faed5c687c75bb650071631a984`（记录值，未独立重算哈希算法） |

本地 `SKILL.md` 正文（与上游 HEAD 逐字一致，CRLF 除外）：

```markdown
---
name: research
description: Investigate a question against high-trust primary sources and capture the findings as a Markdown file in the repo. Use when the user wants a topic researched, docs or API facts gathered, or reading legwork delegated to a background agent.
---

Spin up a **background agent** to do the research, so you keep working while it reads. Start it with a fresh context window.

Its job:

1. Investigate the question against **primary sources** (official docs, source code, specs, first-party APIs), not a secondary write-up of them. Follow every claim back to the source that owns it.
2. Write the findings to a single Markdown file, citing each claim's source.
3. Save it where the repo already keeps such notes; match the existing convention, and if there is none, put it somewhere sensible and say where.
```

### 2.2 上游最新 commit、日期与标签

- 上游 `main` HEAD：`688f28b1fffc493a91d0d92f4a41ec1a8a853194`，提交时间 2026-12-23T08:30:31-06:00（即 2026-12-23T14:30:31Z），标题 `docs: add internal aihero.dev links to 6 skill docs (#1643)`；`pushed_at` 为 2026-12-23T14:30:54Z。参见 [仓库 HEAD](https://github.com/mattpocock/skills/commit/688f28b1fffc493a91d0d92f4a41ec1a8a853194) 与 [GitHub API repo](https://api.github.com/repos/mattpocock/skills)。
- `skills/engineering/research/SKILL.md` 的完整提交历史（`--follow`）只有 3 个相关 commit：
  1. `0d74d01cbc64ca27778a49b38599f70c534e76a0`（2026-07-01T16:32:15+01:00）`feat: add the research skill`，[commit](https://github.com/mattpocock/skills/commit/0d74d01cbc64ca27778a49b38599f70c534e76a0)
  2. `321658273cb1d20b76026717d027d505790106d4`（2026-08-19T09:56:39Z）`Remove all em-dashes from the repo`
  3. `7739eaed7f8f3915437a8def198a6d0d7206dbc7`（2026-10-29T10:24:04Z）`Start subagents with a fresh context window, not a fork (#1341)`，[commit](https://github.com/mattpocock/skills/commit/7739eaed7f8f3915437a8def198a6d0d7206dbc7)、[PR #1341](https://github.com/mattpocock/skills/pull/1341)。该次改动只加了一句 `Start it with a fresh context window.`，原因是部分宿主（如 Codex）派生子代理时默认 fork 父会话，继承主上下文。参见 [CHANGELOG](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/CHANGELOG.md) 与 [AGENTS.md](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/AGENTS.md)。
- 最新标签/发布：`v1.3.2` → commit `d1478fcb140db0b93c0c8df17bcfd311844749d0`（2026-10-29T10:27:29Z；release 发布于 2026-10-29T10:27:41Z），包含 `7739eae`。参见 [release v1.3.2](https://github.com/mattpocock/skills/releases/tag/v1.3.2)。没有比 `v1.3.2` 更新的 tag/release；最新 release 列表见 [GitHub API releases](https://api.github.com/repos/mattpocock/skills/releases?per_page=20)。
- 安装 commit `fe3b143` 的关系：它**不包含在任何 tag 中**（`git tag --contains fe3b143` 为空），位于 `v1.3.2` 之后 25 个 commit、HEAD 之前 47 个 commit；`v1.3.2..HEAD` 之间有 47 个 commit，但 **0 个** 改到 `skills/engineering/research` 路径。文件内容因此可视为与 `v1.3.2` 及 HEAD 相同。
- 上游 HEAD 文件：blob `ffc9eb89849cc4cf74962ce93d786ffd17c6a5dc`，832 字节（LF），内容见 [pinned SKILL.md](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/skills/engineering/research/SKILL.md)；`agents/openai.yaml` blob `e18b96ca0ccc1003889d5d6991386207c2454bc2`。

### 2.3 本地 vs 上游 diff

| 文件 | 本地 | 上游 HEAD | 结果 |
|---|---|---|---|
| `SKILL.md` | 文本与上游相同；CRLF；844 B | blob `ffc9eb8…`；832 B（LF） | **无内容差异**（LF 归一化后完全相等；安装 commit `fe3b143` 与 HEAD 的 blob 相同） |
| `agents/openai.yaml` | 与上游相同（LF 归一化后相等） | blob `e18b96c…`；安装 commit 与 HEAD 相同 | **无差异** |

结论：**上游没有可同步的更新**。把 lock 的 `commit` 从 `fe3b143` 更新为 `688f28b` 只会更新溯源指针（跨过 47 个与 research 无关的 commit），不会改变技能文件；如果不重装，也可以保留现状。上游 `README.md` 明确说这些技能“designed to be small, easy to adapt, and composable… Hack around with them”，`SCOPE.md` 也把宿主特定分支/工作流调整归入用户自己的配置或 fork，因此本地补强符合上游设计取向。参见 [README @ HEAD](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/README.md) 与 [SCOPE.md @ HEAD](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/SCOPE.md)。

### 2.4 上游文档与 issue 状态不一致

- 上游 [docs/engineering/research.md @ HEAD](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/docs/engineering/research.md) 仍写：递归问题 “is an open bug, issue #530… There is no shipped fix.”
- 但 GitHub API 显示 [issue #530](https://github.com/mattpocock/skills/issues/530) 状态为 **closed**（`closed_at: 2026-10-06T12:54:57Z`，`state_reason: not_planned`）。关闭评论说明：阻止子代理再派生子代理是宿主的责任，不是技能该做的；并指向 [.out-of-scope/subagent-recursion.md](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.out-of-scope/subagent-recursion.md)（由 commit `4d04daa` 于 2026-10-06T13:53:57+01:00 新增）。文档页在此之后（2026-10-07，commit `8295b8e`）还被改过，但仍保留 “open bug / no shipped fix” 说法。
- 影响：这是上游文档准确性问题，不是代码差异；即使上游更新文档，也不会改变 SKILL.md 的递归风险。

## 3. 技能现状分析

### 3.1 对照 Agent Skills 规范

规范来源：Agent Skills 规范仓库（`agentskills/agentskills` 固定到 commit `83021e2be457a9b6679148719c1f6074f0ad975e`，2026-11-04）的 [specification.mdx](https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/specification.mdx)、[best-practices.mdx](https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/skill-creation/best-practices.mdx)、[optimizing-descriptions.mdx](https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/skill-creation/optimizing-descriptions.mdx)；Claude Code 官方文档 [skills](https://code.claude.com/docs/en/skills) 与 [sub-agents](https://code.claude.com/docs/en/sub-agents)。

| 检查项 | 规范要求/建议 | 当前情况 | 判断 |
|---|---|---|---|
| 必需 frontmatter | `name` 必填（1–64 字符，小写字母/数字/连字符，与父目录同名，不得首尾或连续连字符）；`description` 必填（1–1024 字符，说明做什么和何时用） | `name: research` 与目录名 `research` 一致；`description` 238 字符；子目录名为 `research` | **合规** |
| description 写法 | 应以用户意图/触发条件为主，含具体关键词；避免过泛；长度硬上限 1024 | 有 “Use when the user wants a topic researched, docs or API facts gathered…”；但最后一条触发条件写成 “reading legwork delegated to a background agent”，偏向实现/角色而非用户意图，且 worker 自身就是 background agent，存在被同一描述再次触发 `research` 的语义歧义；“high-trust” 无操作性定义 | **基本合规，建议收紧** |
| 正文长度/渐进式披露 | 建议 `SKILL.md` 少于 500 行、正文少于约 5,000 tokens；参考资料放 `references/` 按需加载；应告诉代理何时读取参考文件 | 12 行、94 词，远低于限制 | **合规但过薄**：没有任何 `references/`、模板或脚本；核心原则清楚，但缺执行细节（规范 best-practices 建议输出格式用模板、写 gotchas、给默认做法而非菜单） |
| 可选字段 | `license`、`compatibility`（最多 500 字符）、`metadata`（字符串键值映射）、`allowed-tools`（实验性） | 均未使用；无 `metadata` 版本/上游溯源；无 `compatibility` 说明依赖子代理能力 | **非阻断**；可补 `metadata`/`compatibility`，但规范也说多数技能不需要 `compatibility` |
| 命名与调用 | Claude Code 支持 `disable-model-invocation`、`context`、`agent`、`background`、`disallowed-tools` 等扩展字段；Claude Code 之外的 claude.ai/API 仅接受 `name`、`description`、`license`、`compatibility`、`metadata`、`allowed-tools` | 上游刻意不写宿主专有字段，保持可移植与 model-invoked | **可移植性策略合理，但牺牲了宿主原生派发能力**；Claude Code 专有字段不能直接写入可上传/跨宿主的同一份 SKILL.md |
| `agents/openai.yaml` | OpenAI 样例：字符串加引号、键不加引号；`interface.short_description` 25–64 字符；`interface.default_prompt` 可选；`policy.allow_implicit_invocation` 默认 true | 2 个 interface 字段均合规；无 `policy`（即 Codex 侧默认允许模型隐式调用，与上游 `.agents/invocation.md` 的 model-invoked 定义一致）；无 `default_prompt`（可选） | **合规**；若纳入本仓库需补 `policy.allow_implicit_invocation: false` |

上游仓库自己的约定（供对照）：[.agents/invocation.md](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.agents/invocation.md) 规定 model-invoked 技能省略 `disable-model-invocation` 与 `policy` 块、保留丰富触发短语；user-invoked 技能设置 `disable-model-invocation: true` + `policy.allow_implicit_invocation: false`，description 面向人。上游 [check-frontmatter.mjs](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/scripts/check-frontmatter.mjs) 只校验 `name`、`description` 非空与 YAML 可解析。因此当前技能在上游体系内是合规的。

### 3.2 宿主机制与“可执行性”

核心问题：`Spin up a **background agent** to do the research... Start it with a fresh context window.` 是意图描述，不是可执行指令——没有工具名、参数、agent 类型、worker 简报文本、失败回退。上游为了跨宿主可移植刻意如此：issue #530 的验收标准明确写 “No harness-specific tool or agent-type names are introduced (keep it harness-neutral)”，[.agents/invocation.md](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.agents/invocation.md) 也要求依赖用 “Call the Skill tool with…” 这类工具级表述，但未见对“子代理工具”的统一抽象。结果是模型只能按宿主自行猜测，且不同宿主行为差异很大：

| 宿主 | 官方能力与调用方式 | 对当前技能的影响 |
|---|---|---|
| **OpenCode**（本机宿主） | 发现路径包含全局兼容目录 `~/.agents/skills`；技能 ID 由路径决定（`research`），frontmatter `name` 仅显示名；`description` 用于模型发现；`skill` 工具按 ID 加载正文。`subagent` 工具“starts a child session with a configured subagent. Supply the agent ID, a short `description`, and a complete `prompt`”；**子代理始终后台运行**，立即返回 `sessionID`，空闲时通知父会话；仅 subagent-mode agent 可用；**默认嵌套深度为 1**。内置 `general` 用于研究/多步工作、工具广，但**不能再派生子代理**；`explore` 只搜索读取、不能编辑。权限动作 `subagent` 可按 agent ID 限制父代理能调用谁。来源：[Opencode skills](https://opencode.ai/docs/skills/)、[Opencode agents](https://opencode.ai/docs/agents/)、[Opencode tools](https://opencode.ai/docs/tools/) | 本地副本放在 `~/.agents/skills/research` 会被发现（全局兼容源）。技能描述的能力与 `subagent` + `general` 高度吻合，且 OpenCode 结构性阻止 `general` 再派发、默认深度 1，因此 #530 类递归在 OpenCode 内置 `general` 路径上基本被宿主兜底。但当前技能未点名工具/agent ID/worker prompt，也未说明无子代理能力时的回退；若调用 `explore` 则无法写报告文件。 |
| **Claude Code** | 官方 `Agent` 工具启动子代理；子代理默认独立新鲜上下文、默认后台运行；后台子代理保留 `Read`、`Grep`、`Glob`、`Bash`、`Edit`、`Write`、`WebFetch`、`WebSearch`、`Skill` 等工具（移除部分内置工具）。技能原生支持 `context: fork`（在子代理中运行技能，`agent` 指定子代理类型，`background` 默认 true）与 `disallowed-tools`（在 `context: fork` 下作用于被 fork 子代理的调用）。官方文档甚至给出 “Research skill using Explore agent” 的 `context: fork` 示例。来源：[Claude Code skills](https://code.claude.com/docs/en/skills)、[Claude Code sub-agents](https://code.claude.com/docs/en/sub-agents) | 当前技能依赖模型自行调用 `Agent` 工具，未使用 `context: fork`；`general-purpose` 拥有 Agent 工具（达到深度上限前），worker 看到 “Spin up a background agent” 可能再次派生，正是 [issue #530](https://github.com/mattpocock/skills/issues/530) 在 Claude Code 的复现路径（报告实测约 450k tokens / 259 次工具调用）。**特别注意**：若直接给当前 SKILL.md 加 `context: fork`，Claude Code 会把整份技能正文当作子代理 prompt，正文里的 “Spin up a background agent” 反而会诱发递归；必须先把正文改写为 worker 简报。`Explore` 排除 `Edit`/`Write`，不适合需要写 Markdown 文件的研究任务（除非只读+父代理写文件）。 |
| **Codex** | `agents/openai.yaml` 为 Codex 专用 UI/策略元数据；`policy.allow_implicit_invocation` 默认 true。上游 [CHANGELOG](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/CHANGELOG.md) 说明 Codex 某些模型派生子代理时默认 fork 父会话，因此 #1341 加入 “fresh context window”。issue #530 评论补充有人在 Codex + GPT-5.6-sol 复现嵌套。OpenAI 官方 `developers.openai.com/codex/skills` 在本环境返回 403，未能直接核对 Codex 子代理工具名/参数 | 可确认本地 `openai.yaml` 合规且允许隐式调用；无法从官方文档核实具体子代理调用参数（见文末限制），本地补强时应对照实际 Codex 文档/版本验证工具名。 |

**评估结论**：该技能“意图清晰、规范合规、篇幅克制”，但**可执行性依赖宿主与模型自行推断**，缺少显式 worker 简报、递归防护和失败回退；在 OpenCode 上风险较低（`general` 不能再派发、默认深度 1），在 Claude Code / Codex 上已有可复现的重复派发与静默空转报告。

### 3.3 输出要求与质量保障（对照上游自述）

当前正文关于输出只有两句： “Write the findings to a single Markdown file, citing each claim's source.” 与 “Save it where the repo already keeps such notes; match the existing convention, and if there is none, put it somewhere sensible and say where.”

上游维护者自己的 [docs/engineering/research.md](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/docs/engineering/research.md) 明确列出这些缺口：

- **来源门槛**：模型自行决定什么是 high-trust 来源；没有 allowlist、domain gate 或 verification pass；唯一保护是每条声明附引用，建议人工随机点开两三条验证。
- **停止条件**：没有停止条件；问题范围需用户自己收窄，窄问题效果远好于 “research X”。
- **文件归属与时效**：技能对保存位置没有更多意见；社区观点倾向只留 ADR、不留 research 文件（研究文件记录“写作当天为真”，过期文件可能污染后续阅读），认为这类文件不应进 git、也没有标准位置。
- **复用**：后续会话不会自动加载已有 research 文件，需要人工/技能显式引用。
- **委派失败**：若用户全局指令禁止代理再委派，后台代理会拒绝任务，而技能“什么也不做且不告知”（原话：the skill does nothing without telling you）。
- **递归**：文档仍把 #530 写成 open bug，但 issue 实际已 closed as not planned（宿主责任）。

对照规范 best-practices：输出格式应提供模板（agents 对具体结构匹配更好）；当前没有模板、没有引用格式、没有冲突处理、没有“事实/推断/建议”分离、没有访问失败记录、没有报告回传短契约。规范也建议把模板放 `assets/` 或 `references/`，只在需要时加载，避免把 SKILL.md 撑大。

**本仓库现状**：`F:\WorkSpace\skill\reports\` 目前只有两个 JSON 报告（`skillevaluator-quality.json`、`skillevaluator-tier1.json`），**没有 Markdown 调研报告约定**；README 的固定结构、手动调用要求也没有为 research 留位置。因此“save where the repo already keeps such notes”在本仓库没有明确落点，代理只能临时编造位置。

**本仓库集成冲突（若把技能纳入 `F:\WorkSpace\skill\skills/`）**：`scripts/check-skills.mjs` 强制要求每个技能 `disable-model-invocation: true`，且 `agents/openai.yaml` 必须有 `policy.allow_implicit_invocation: false`；README 还要求 description 面向人、不写 `Use when...` 触发短语，并按固定章节结构编写。上游 research 是 model-invoked（无这两个字段、description 含 `Use when...`、12 行正文），直接复制会校验失败，需要明确选择“保持用户级外部依赖”还是“本地 fork 并记录差异”。

## 4. 可调整方向（按优先级）

**先说明“上游同步能否解决”**：不能。本地与上游 HEAD 内容一致，无上游更新可同步；递归问题上游明确 out of scope（[.out-of-scope/subagent-recursion.md](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.out-of-scope/subagent-recursion.md)）；上游文档过期只影响认知，不影响技能行为。以下调整均属于**本地需要补强**（本地 fork/覆盖或用户级副本补丁）。

### P0-1：拆分调用者/执行者，禁止递归，并提供可执行的宿主映射

**改什么**：把正文改成明确分段：`Caller`（只派发一次、传完整 worker brief、无子代理时回退）与 `Worker brief`（自包含、明确“你已经是 worker，自己做研究，不得再调用 research 或派生子代理”）。把宿主工具映射与结构化限制放进 `references/host-dispatch.md`（按需加载）或宿主专用适配器。

**为什么**：issue #530 已证实 worker 把同一技能指令理解为自己也应 “spin up a background agent”，在 Claude Code 产生三层重复执行、约 450k tokens，在 Codex 也复现；上游拒绝加 prose guard（认为宿主责任），但 Claude Code 的 `general-purpose` 默认带 Agent 工具，OpenCode 的 `general` 才不会继续派发。仅靠一句 “Start it with a fresh context window” 没有解决“只派发一次”。另外上游文档承认：全局指令禁止委派时技能会静默失败，需要显式回退。

**改成什么（示例，保留在 SKILL.md 的开头部分）**：

```markdown
## Caller: dispatch exactly once

Hand the question to exactly one worker using your host's subagent mechanism, with a fresh context window.
Pass the complete Worker brief below; do not ask the worker to load this skill or spawn another agent.

- If you are already running as a subagent inside this task: do NOT spawn anyone. Do the research yourself.
- If the host has no subagent capability (or delegation is denied): do the research in the current session and say that you fell back; never stop silently.

## Worker brief (paste into the subagent prompt)

You are the research worker. Do the work yourself; never invoke `research` again or spawn subagents.
Answer the question against primary sources only... [再附上第 3 节规则/模板]
```

**宿主映射参考（`references/host-dispatch.md` 示例；本地新增，带宿主名称会偏离上游“harness-neutral”约束，因此不要塞进可移植核心正文）**：

```markdown
| Host | Concrete dispatch |
|---|---|
| OpenCode | Call the `subagent` tool with agent ID `general`, a short `description`, and `prompt` = the full Worker brief. Subagents always run in the background with fresh context; built-in `general` cannot launch more subagents and default nesting depth is 1. |
| Claude Code | Preferred: use a Claude-specific copy with `context: fork`, `agent: general-purpose`, `background: true`, `disallowed-tools: Agent`, and a body written as the Worker brief. Otherwise call the Agent tool with `subagent_type: general-purpose` and the Worker brief. Never put the current Caller body unchanged under `context: fork`. |
| Codex | Spawn a fresh-context subagent (not a conversation fork) and pass the Worker brief; verify the exact tool/parameter names against the current Codex docs for your version. |
```

**结构化防护（优先于纯文字）**：

- OpenCode：内置 `general` 已不能再派生子代理（官方 agents 文档）；如需自定义 `research-worker` subagent，可在其权限中 deny `subagent`，父代理通过权限白名单只允许该 agent。`subagent` 工具需要完整 prompt，正好承载 Worker brief。
- Claude Code：若使用 Claude 专有副本，可在 frontmatter 写 `context: fork` + `agent: general-purpose` + `background: true` + `disallowed-tools: Agent`（官方文档说明 `context: fork` 下 `disallowed-tools` 作用于被 fork 子代理的调用；后台子代理保留 `Write`、`WebFetch`、`WebSearch` 等工具，能写报告）。注意这些是 Claude Code 扩展字段，不能用于 claude.ai/API 上传的标准六字段（`name`、`description`、`license`、`compatibility`、`metadata`、`allowed-tools`）。
- Codex：受限于官方文档 403 未核实，先按实际版本确认子代理工具与禁用嵌套的方式，不要仅靠 prose guard。

### P0-2：输出契约、引用/核验规则、冲突处理与保存约定

**改什么**：新增 `references/report-template.md` 并在 SKILL.md 明确“写文件前读取该模板”；规定引用格式、来源分级、核验清单、冲突处理与返回给主会话的短契约；在仓库内确定并写明保存路径与命名规则。

**为什么**：当前只有一句 “citing each claim's source”，上游文档承认无模板、无 allowlist、无 verification pass、无停止条件、无文件归属约定；本仓库 `reports/` 只有 JSON，无 Markdown 约定。规范 best-practices 建议“输出格式用模板”（比纯文字描述更可靠）并建议长模板放 `assets/`/`references/` 按需加载。

**改成什么（模板示例，`references/report-template.md`）**：

```markdown
---
title: "<调研问题>"
date: 2026-12-25
question: "<一句话问题>"
status: answered | partial | blocked
---

# <标题>

## 结论（TL;DR）
- <最多 5 条直接答案，每条附来源链接>

## 范围与子问题
- Q1: ...；Q2: ...；明确不在范围内: ...

## 发现
| # | 结论 | 证据（原文摘录/代码位置） | 来源（URL，固定到 commit/tag/版本，附访问日期） | 来源级别 | 状态 |
|---|---|---|---|---|---|
| 1 | ... | ... | [标题](https://.../commit/<sha>) | 一手 | 已访问 |

## 冲突、不确定性与未验证项
- <来源冲突：双方说法、日期/版本、采信哪一方及理由；无法验证项与访问失败（URL、日期、HTTP 状态/错误）>

## 参考来源
- [标题](URL) — commit/tag/版本，访问日期 2026-12-25，一手/二手，可访问/403/超时
```

**引用与核验规则（写进 SKILL.md 或 references/report-template.md）**：

- 每条事实性结论都附可追溯 URL；代码/规范/版本类声明固定到 commit、tag 或带日期的文档版本，不只链会漂移的 `main`；记录访问日期（如 2026-12-25）。
- 区分一手来源（官方文档、源码、规范、第一方 API）与二手来源；优先引用拥有该事实的源头；若只能拿到二手/摘要，明确标注“二手/未验证”，不得用搜索摘要冒充原文。
- 记录访问失败：404/403/登录/超时如实写入报告并换官方 API/raw/commit 入口，仍不可得则列为开放问题，不凭记忆补全。
- 冲突处理：优先拥有该事实的规范/源码更新版本，并注明版本或日期；无法裁决时并列双方（附日期）并标记“未解决”。
- 区分“观察到的事实 / 推断 / 建议”；不要混合在同一句里。
- 核验 pass：交卷前重新打开每条引用（至少随机抽验 2–3 条，规范化后可全量抽验），确认链接可访问且确实支持该结论；不支持则删改或标记未验证。
- 停止条件：开始前把问题拆成 1–3 个可回答子问题并设预算（例如每子问题最多 N 个一手来源或两轮检索）；每个子问题有一手来源结论，或明确列为未解决/受阻即停止；“research X” 这类过宽问题先收窄或向用户确认。
- 本报告返回主会话的短契约（与 PhinnPeng 仓库现有状态枚举一致）：`DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED` + 报告路径 + 3–6 行关键结论 + 访问受限说明。

**本仓库保存约定建议**：

- 当前 `reports/` 只有 JSON；建议在 README/AGENTS 中新增一条约定（本报告不修改其他文件），例如持久可引用的调研报告写到 `reports/research/YYYY-MM-DD-<kebab-slug>.md`，文件名 slug 小写连字符、日期用 UTC 或本地日期固定一种；若仅是一次性任务证据，可仿照 `agent-orch` 放到 `.agent/research/<YYYYMMDD>-<slug>/reports/<task-id>.md`（该目录默认通过 `.git/info/exclude` 忽略，见仓库 README）。
- 考虑到上游文档转述的社区观点（研究文件时效短、易过期、倾向不入 git），建议明确“报告是否提交”：要么在 README 标为不入库/归档清理策略，要么要求报告头部 `date`/`status` 并在过期时标注；无论选哪种，都让技能在“repo 无既有约定”分支里直接落到该约定，而不是临时“somewhere sensible”。

### P1-3：来源门槛、范围/停止条件、失败回退（可并入 P0-1/P0-2，但值得单列测试用例）

**改什么**：在 Worker brief 中写明“什么算一手来源、二手何时允许、阻塞时怎么办”；在 Caller 段写明派发失败/无子代理能力/权限拒绝时的回退。**为什么**：上游文档明确说无 allowlist/domain gate/verification pass、无停止条件，且再委派被全局规则禁止时会静默无输出；这些会造成“五份研究子代理对着垃圾来源给出更自信的错误答案”或“技能看起来没执行”。**示例**：

```markdown
## Source rules
Accept as primary: official docs, source code at a pinned commit, specifications, first-party APIs.
Use a secondary source only if the primary is inaccessible or does not exist; label it "secondary/unverified" and record why the primary was unavailable.
If a claim cannot be traced to the owning source, either omit it or list it under "不确定性/未验证项".
Stop when each sub-question has a primary source or is explicitly listed as blocked; set a source budget before starting and report gaps when the budget is hit.

## Caller failure handling
- No subagent tool / delegation denied: run the research in the current session and say so.
- Subagent reports NEEDS_CONTEXT: answer with a context pointer or narrow the question; do not respawn duplicates.
```

### P1-4：若纳入 `F:\WorkSpace\skill` 仓库，按本仓库手动调用约定做本地 fork

**改什么**：不要直接把上游 research 目录复制进 `skills/`（会触发 `scripts/check-skills.mjs` 失败）；选择二选一：（a）保持用户级 `~/.agents/skills/research` 外部依赖，不在本仓库收录；（b）本地 fork 到 `skills/research/`，补齐本仓库元数据并记录与上游的差异（来源 commit、改动摘要）。**为什么**：本仓库 README 明确“所有技能都设为手动调用”，`check-skills.mjs` 强制 `disable-model-invocation: true`、`agents/openai.yaml` 的 `policy.allow_implicit_invocation: false`，并要求 description 面向人、不含 `Use when...` 触发短语；上游模型调用配置与之直接冲突。**示例（本地 fork 的 frontmatter 与 openai.yaml）**：

```yaml
---
name: research
description: 调研问题并产出带引用的 Markdown 报告（人工调用）
disable-model-invocation: true
metadata:
  version: "0.1.0"
  upstream: "mattpocock/skills@688f28b1fffc493a91d0d92f4a41ec1a8a853194"
  upstream_path: "skills/engineering/research/SKILL.md"
---
```

```yaml
interface:
  display_name: "Research"
  short_description: "Research from high-trust sources"
policy:
  allow_implicit_invocation: false
```

若选择保留上游 model-invoked 行为，则必须明确它不属于本仓库“手动技能”规则（checker 会报错），或调整仓库 checker（本次不修改）。

### P2-5：收紧 description、补溯源元数据（可选）

**改什么**：把 description 的最后一项从 “delegated to a background agent” 改为纯用户意图触发，避免 worker 自触发语义；在本地 fork 的 `metadata` 记录上游 commit/tag 与本地版本（上游本身无版本字段）；可选把 lock 的 commit 更新到 HEAD 以便溯源（非功能必需）。**为什么**：规范 `optimizing-descriptions` 建议触发短语聚焦用户目标而非内部机制；spec 的 `metadata` 可放字符串键值（如 version/upstream）；本地安装 commit 落后 47 个 commit 但 content 相同，更新指针只是记账。**示例**：

```yaml
description: Investigate a question against high-trust primary sources (official docs, source code, specs, first-party APIs) and capture a cited Markdown report in the repo. Use when the user wants a topic researched, docs or API facts or version claims verified, or evidence gathered for a decision.
```

（长度仍远小于 1024 字符；不要加入 Claude Code 专有字段到可移植 SKILL.md 中，专有字段请放宿主专用副本或独立 subagent 配置。）

## 5. 参考来源（访问日期均为 2026-12-25 UTC）

### 上游仓库（固定到 commit/tag/issue）

- 上游仓库与 HEAD：https://github.com/mattpocock/skills ；HEAD commit `688f28b1fffc493a91d0d92f4a41ec1a8a853194`：https://github.com/mattpocock/skills/commit/688f28b1fffc493a91d0d92f4a41ec1a8a853194
- research SKILL.md @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/skills/engineering/research/SKILL.md
- research SKILL.md @ 安装 commit `fe3b143`：https://github.com/mattpocock/skills/blob/fe3b143d813e0d9f0b22531e4e4c5f239745d643/skills/engineering/research/SKILL.md
- research agents/openai.yaml @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/skills/engineering/research/agents/openai.yaml
- 最后变更 commit `7739eaed`（PR #1341）：https://github.com/mattpocock/skills/commit/7739eaed7f8f3915437a8def198a6d0d7206dbc7 ；PR：https://github.com/mattpocock/skills/pull/1341
- 初始新增 commit `0d74d01c`：https://github.com/mattpocock/skills/commit/0d74d01cbc64ca27778a49b38599f70c534e76a0
- 安装 commit `fe3b143d`：https://github.com/mattpocock/skills/commit/fe3b143d813e0d9f0b22531e4e4c5f239745d643
- 版本标签 `v1.3.2` release：https://github.com/mattpocock/skills/releases/tag/v1.3.2 ；tag 指向 commit `d1478fcb`：https://github.com/mattpocock/skills/commit/d1478fcb140db0b93c0c8df17bcfd311844749d0
- 上游文档页 docs/engineering/research.md @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/docs/engineering/research.md
- issue #530：https://github.com/mattpocock/skills/issues/530
- .out-of-scope/subagent-recursion.md @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.out-of-scope/subagent-recursion.md
- SCOPE.md @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/SCOPE.md
- AGENTS.md @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/AGENTS.md
- .agents/invocation.md @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.agents/invocation.md
- README.md @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/README.md
- CHANGELOG.md @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/CHANGELOG.md
- .claude-plugin/plugin.json @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/.claude-plugin/plugin.json
- check-frontmatter.mjs @ HEAD：https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/scripts/check-frontmatter.mjs
- GitHub API（repo / 指定路径 commits / tags / releases / issue 530）：https://api.github.com/repos/mattpocock/skills 、https://api.github.com/repos/mattpocock/skills/commits?path=skills/engineering/research/SKILL.md 、https://api.github.com/repos/mattpocock/skills/tags 、https://api.github.com/repos/mattpocock/skills/releases 、https://api.github.com/repos/mattpocock/skills/issues/530

### Agent Skills 规范与官方文档

- Agent Skills 规范（仓库固定 commit `83021e2b`）：https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/specification.mdx
- 最佳实践：https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/skill-creation/best-practices.mdx
- 描述优化：https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/skill-creation/optimizing-descriptions.mdx
- 客户端实现指南（渐进式披露/发现/激活）：https://github.com/agentskills/agentskills/blob/83021e2be457a9b6679148719c1f6074f0ad975e/docs/client-implementation/adding-skills-support.mdx
- Claude Code Skills 官方文档：https://code.claude.com/docs/en/skills
- Claude Code Subagents 官方文档：https://code.claude.com/docs/en/sub-agents
- OpenCode Skills 官方文档：https://opencode.ai/docs/skills/
- OpenCode Agents 官方文档（subagent mode、内置 general/explore、权限）：https://opencode.ai/docs/agents/
- OpenCode Tools 官方文档（`subagent` 工具、始终后台、默认嵌套深度 1）：https://opencode.ai/docs/tools/
- OpenAI Codex `openai.yaml` 字段样例（固定 commit `f8cc658d`）：https://github.com/openai/codex/blob/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/skills/src/assets/samples/skill-creator/references/openai_yaml.md
- OpenAI Codex SKILL.md 规范指引（仓库固定 commit）：https://github.com/openai/codex/blob/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/skills/src/assets/samples/skill-creator/SKILL.md

### 本地一手来源（非 URL）

- `C:\Users\Administrator\.agents\skills\research\SKILL.md`
- `C:\Users\Administrator\.agents\skills\research\agents\openai.yaml`
- `C:\Users\Administrator\.agents\.skill-lock.json`
- `F:\WorkSpace\skill\README.md`
- `F:\WorkSpace\skill\scripts\check-skills.mjs`
- `F:\WorkSpace\skill\reports\`（现有 `skillevaluator-quality.json`、`skillevaluator-tier1.json`）

## 6. 不确定项与访问限制

1. **agentskills.io 不可达**：`https://agentskills.io/specification` 在本环境连接超时（curl 28，尝试 21.5s 后失败），无法直接读取网站版规范；改用官方规范仓库 `agentskills/agentskills`（commit `83021e2b`，2026-11-04）内的同一 `specification.mdx` / `best-practices.mdx` / `optimizing-descriptions.mdx` 作为一手规范来源。网站内容若与仓库有版本差异，未核实。
2. **Anthropic Platform 页面区域受限**：`https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview` 与 `.../best-practices` 返回 “App unavailable in region”，未作为直接证据；改用 Anthropic 官方 Claude Code 文档（`code.claude.com/docs/en/skills`、`code.claude.com/docs/en/sub-agents`）与 Agent Skills 规范仓库。
3. **OpenAI Codex 官方文档 403**：`https://developers.openai.com/codex/skills` 返回 HTTP 403；未能直接读取 Codex 官方 Skills 页面，因此 Codex 子代理的具体工具名/参数未从官方文档核实。报告中 Codex 相关结论来自上游仓库 CHANGELOG/issue #530（Codex fork 默认行为、复现记录）与 OpenAI `openai/codex` 仓库内的 `openai_yaml.md` 样例（固定 commit `f8cc658d`）；本地调整时需按实际 Codex 版本验证。
4. **未独立重算 `skillFolderHash`**：lock 中的 `2f8f36af…` 直接引用，未复现安装器的目录哈希算法；不影响 SKILL.md / openai.yaml 的 blob 级内容对比。
5. **上游时点性**：所有“最新”结论以 2026-12-25 UTC 抓取为准（HEAD `688f28b`、release `v1.3.2`）；之后上游 `main` 可能继续前进。报告中的 `main` 链接均固定到具体 commit；标签/发布也可能新增。
6. **`v1.3.2` 与安装 commit 的关系**：安装 commit `fe3b143` 不在任何 tag 中，但 `v1.3.2` 是它的祖先（`v1.3.2..fe3b143` 共 25 个 commit）；因 `fe3b143..HEAD` 未触碰 research 路径，所以“内容等价于 v1.3.2/HEAD”成立。若未来要向上游反馈，只能提 issue（[CONTRIBUTING.md](https://github.com/mattpocock/skills/blob/688f28b1fffc493a91d0d92f4a41ec1a8a853194/CONTRIBUTING.md) 说明 PR 仅对协作者开放）；文档 #530 过期问题属低优先事实修正。
7. **未运行技能或修改技能**：本次只做静态文件/上游/文档核查与报告落盘，未触发 research 子代理、未改动技能本体或仓库其他文件。
