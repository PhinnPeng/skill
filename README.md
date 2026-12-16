# PhinnPeng Skill Library

PhinnPeng 的个人 Agent Skill 技能库：收录可复用的 `SKILL.md`、多代理调度命令模板与工作流约定。适用于 OpenCode、Claude Code、Codex 等支持 Agent Skills 的代理工具。

## 目录结构

```text
.
├── README.md
├── LICENSE
├── skills/                         # 技能：skills/<name>/SKILL.md
│   ├── subagent-orchestration/     # 主工作流调度 + 无冲突并发
│   ├── git-push/                   # 安全推送远程分支
│   ├── read-agents-md/             # 读取并内化 AGENTS.md
│   ├── plan-with-story/            # Spec Coding 规划输出
│   └── prd-review-optimizer/       # PRD 结构审查与优化
└── commands/
    └── subagents.md                # OpenCode 自定义命令：/subagents
```

## 技能列表

| 技能 | 用途 | 版本 |
|------|------|------|
| [subagent-orchestration](skills/subagent-orchestration/SKILL.md) | 主工作流作为调度者：拆解任务图，按依赖与写入范围判冲突，无冲突任务并发派发（上限 5），有冲突或依赖的任务串行，统一验收、集成与上报 | 1.0 |
| [git-push](skills/git-push/SKILL.md) | 推送本地分支到远程：先查状态、fetch/rebase 同步、再安全 push 并总结结果 | 1.0 |
| [read-agents-md](skills/read-agents-md/SKILL.md) | 定位并读取适用的 AGENTS.md，对照近期对话检查偏差并修正 | 1.0 |
| [plan-with-story](skills/plan-with-story/SKILL.md) | 按 Spec Coding 规格先行思想输出结构化方案（前后端设计、实现步骤、文件清单） | 1.0 |
| [prd-review-optimizer](skills/prd-review-optimizer/SKILL.md) | 以 `template/PRD指南.md` 为基准审查并优化 PRD，先给建议待确认，再改文档 | 1.2 |

`git-push`、`read-agents-md`、`plan-with-story`、`prd-review-optimizer` 由 [PhinnPeng/pp-skills](https://github.com/PhinnPeng/pp-skills) 迁移而来。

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

## 新增技能规范

1. 目录：`skills/<kebab-case-name>/SKILL.md`。
2. Frontmatter 必填 `name`（与目录名一致的小写连字符名）与 `description`（写清「做什么 + 何时使用」，中英混合时把触发关键词写全）。
3. 建议补 `metadata.author: phinnpeng` 与 `metadata.version`。
4. 可选资源放在技能目录下：`agents/openai.yaml`、`scripts/`、`references/`、`template/`、`assets/`。
5. `SKILL.md` 保持可独立执行：目标、何时使用、流程步骤、汇报格式、原则。

## 许可

[MIT](LICENSE) © PhinnPeng
