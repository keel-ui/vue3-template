---
name: keel-dependency-doctor
description: 对前端或移动端微应用的 package.json 执行静态依赖体检与升级风险预演，通过内置确定性脚本排查跨端误引 PC 依赖、直引 Formily UI 包、未锁版本通配符、重复依赖声明与旧插件冲突，并结合 MCP 消费契约给出升级清单；初始化新工程请用 keel-create-microapp。
---

# Keel 微应用依赖体检与升级预演医生

## 触发条件

- 准备升级 `@keel-ui/components`、`@keel-ui/hooks`、`@keel-ui/utils`、`@keel-ui/tokens` 或 Vite / Vue 相关依赖前，需要评估破坏性变更与升级检查项。
- 接手存量微应用或排查构建/样式隔离/移动端打包异常时，需要对 `package.json` 做全面依赖健康度诊断。
- 需要核查移动端项目是否误引 PC 端包、业务项目是否误装 `@formily/antdv` 或存在 `*`/`latest` 浮动版本。

## 不适用场景

- 从零初始化全新 Keel 微前端工程骨架：使用 `keel-create-microapp`。
- 查询单个组件 Props、Events 或官方文档示例：使用 `@keel-ui/mcp` 的 `get_component_docs` / `get_component_schema`。
- 检查单次 Git diff 的代码范围蔓延与组件行数超标：使用 `keel-scope-creep-detector`。

## 硬约束（禁止/必须）

- **纯静态只读体检**：内置脚本读取 `package.json` 与显式指定的源码，严禁触碰 `.npmrc`、读取私服鉴权 Token 或在未经确认时执行 `pnpm up` / 改写锁文件。
- **必须联动 MCP 核对消费契约**：凡体检报告中检出 `@keel-ui/components`，必须调用 `@keel-ui/mcp` 的 `get_consumption_contract({ componentsVersion })` 核对当前版本与目标版本的包入口及 peerDependencies；未知版本严禁凭记忆推断新能力。
- **阻断级依赖违规必须标红**：
  - 移动端微应用（含 `vant` / `@keel-ui/mobile-formily` / `@capacitor/core`）严禁引入 `@keel-ui/components`、`ant-design-vue`、`antdv-next`、`vxe-table`；
  - 同一工程禁止混装 v3（`ant-design-vue` / `3.x` UI 包）与 v4（`antdv-next` / `4.x` UI 包），未经验证的预发布 RC 版本禁止触发自动安装建议；
  - 业务微应用禁止直接依赖旧 `@formily/*` 包；
  - 严禁在生产项目中使用 `latest`、`*`、`next` 等不可复现浮动版本。
- **升级核查**：v3 存量项目不得自动被提示升级至 v4；v2 → v3 移除已退役 `@keel-ui/components/vite` 走 [v3 迁移](../keel-v3-migration/SKILL.md)（`v2-to-v3`），v3 → v4 底座切换必须显式使用 `npx @keel-ui/codemod v3-to-v4 --dry-run` 并参照 `/guide/migration-v4` 整组验证。

## 标准代码骨架

运行本地确定性依赖体检脚本：

```bash
# 1. 自动识别项目形态（PC / Mobile）并输出 JSON 诊断报告
node .agents/skills/keel-dependency-doctor/scripts/diagnose-deps.mjs --pkg ./package.json --json

# 2. 可重复传入入口与业务文件，检查重型导入
node .agents/skills/keel-dependency-doctor/scripts/diagnose-deps.mjs --file src/main.ts --file src/views/editor/index.vue --json

# 3. 强制按移动端规则体检
node .agents/skills/keel-dependency-doctor/scripts/diagnose-deps.mjs --pkg ./package.json --mode mobile --json
```

标准升级预演报告输出格式：

```markdown
### 依赖体检与升级预演报告
- **项目形态**：PC 微应用 / 移动端微应用（结论：`HEALTHY` / `WARNINGS` / `ACTION_REQUIRED`）
- **阻断项（Error）**：跨端误引 / 直引 Formily UI / 未锁版本清单
- **告警项（Warn）**：重复依赖 / 旧样式隔离插件冲突
- **@keel-ui 升级核验**：已结合 `get_consumption_contract` 核对目标版本 exports、peerDependencies 与验证命令
- **升级后必跑验证**：`pnpm type-check` → `pnpm lint:check` → `pnpm build`
```

## 交付检查清单

- [ ] 已运行 `scripts/diagnose-deps.mjs` 输出完整分级体检清单。
- [ ] 已对 `@keel-ui/components` 目标版本调用 `get_consumption_contract` 核对真实契约。
- [ ] 已明确指出重型按需依赖（Monaco / ECharts / Office Preview）的首屏分包核验点。
- [ ] 未在用户确认前擅自升级依赖或改动锁文件。

## 失败兜底策略

- 本地找不到 `scripts/diagnose-deps.mjs` 时，提示先运行 `npx -y @keel-ui/skills-cli sync` 安装技能，禁止编造替代脚本。
- 若 `@keel-ui/mcp` 当前不可用或目标版本超出本地索引范围，明确告知用户并要求核对目标包 `node_modules/@keel-ui/components/package.json` 的真实 `exports` 字段。
