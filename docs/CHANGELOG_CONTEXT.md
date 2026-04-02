# CHANGELOG_CONTEXT

> 目标：记录“功能级上下文”，让新线程先读这份文档就能知道最近改动和影响面。

## 模板

### YYYY-MM-DD - 主题
- 背景：为什么要做这次改动。
- 改动：做了哪些功能或重构。
- 影响模块：`路径A`、`路径B`
- 数据流/接口变化：是否新增字段、消息类型、API 行为。
- 回归关注点：需要重点验证的场景。
- 后续待办：未完成但相关的下一步。

## 2026-04-02 - 项目索引包初始化
- 背景：降低新线程反复全量读仓库的 token 成本。
- 改动：新增 `docs/PROJECT_INDEX.md`、`docs/project-map.json`、模块 README，以及索引生成脚本 `scripts/update-project-index.mjs`。
- 影响模块：`docs/`、`scripts/`
- 数据流/接口变化：无运行时逻辑变化，仅文档与开发流程增强。
- 回归关注点：执行 `node scripts/update-project-index.mjs` 后文档是否可正常更新。
- 后续待办：将该步骤加入团队 PR 检查清单。
