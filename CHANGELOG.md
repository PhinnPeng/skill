# Changelog

本仓库遵循语义化版本（SemVer）；`0.x` 阶段的 minor 版本可包含破坏性调整。

## [0.2.0] - 2026-12-25

### Changed

- 主会话改为 EA 式前台：只与用户对话、派发/回收子代理并转交短契约；拆解、写简报、台账、`preflight`、验收、汇总与 wiki 全部交子代理
- 新增“编排子代理 + 主会话传话”架构：编排子代理不再派发子代理，执行/集成通过 `DISPATCH` 工单由主会话派发 worker
- 新增轻量模式：单任务且无依赖、无并发需要时仅 `init` 任务目录，跳过 `ledger upsert-task` 与 `preflight`；出现多任务/拆分/并发时在同一任务目录升级标准模式
- 新增 `NEEDS_DECISION` 回报与 `needs_decision` 台账状态，固化“主会话聚合一问问用户 → 决定落盘 → 恢复重排”的决策回路
- 新增项目级 wiki：`.agent/agent-orch/wiki/`（`index.md` + 主题页；日期与 commit 锚定、旧记录保留并标注 supersedes；沿用忽略规则不入库），仅编排子代理读写
- 更新 `SKILL.md`、新增 `references/ea-protocol.md`；`references/conflict-and-batches.md` 按新角色改写；`references/scripts.md` 仅增补 `needs_decision` 与 `wiki/`（既有脚本契约不变）
- 更新 `README.md`、`agents/openai.yaml`；新增 `tests/orchestrator.test.mjs`（`needs_decision` 接受/校验/报告计数回归）

## [0.1.1] - 2026-12-25

### Changed

- 预发布基线：将尚未公开发布的 `2.x` 开发编号重置为 `0.1.1` 预发布基线；`HEAD` 中 `2.1.1` 对应的旧评测报告不再视为本版本凭证。
