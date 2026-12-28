---
trigger: always_on
---

# Keel UI v3 / v4 业务开发规则

- 先查 `get_codegen_rules` 与 `resolve_keel_imports`，按当前项目版本确认具名导入、样式和 peer（v3 基础组件库使用 `ant-design-vue` / `@ant-design/icons-vue`，v4 使用 `antdv-next` / `@antdv-next/icons`，禁止同工程跨代混用）。配置前查 `get_component_schema`，复杂交互查 `get_demo`。离线用生成参考、llms-full.txt 或当前安装包的 exports。
- Keel v3 / v4 默认采用「1 + 3」。日常 13 个轻量组件及其类型统一从 `@keel-ui/components` 具名导入，精细按需时可选领域包，须显式声明对应直接依赖。Monaco、ECharts、Office Preview 分别独立安装，用 `defineAsyncComponent` 懒加载。迁移场景加载 `keel-v3-migration`（v2 → v3 用 `v2-to-v3`，v3 → v4 用 `npx @keel-ui/codemod v3-to-v4 --dry-run`）。
- 使用 `--keel-*` 语义 Token，Chrome 90 默认用主题同步的 RGB 通道 `rgba(var(--primary-color-rgb), 0.1)` 派生主色透明态。金额、主键、雪花 ID 按字符串透传。
- SFC 按 script setup、template、scoped style 排列。业务 Less 从 scoped style 块引入，页面入口保持组合视图职责。
- 交付前逐文件跑 `validate_keel_code`。新增或修改 Schema 时用 `verify_formily_schema` 核验相关场景。最终依据项目门禁和真实浏览器验收。

## 按任务加载 Skill

- Spec-First 整页预览与确定性编译读取 `.agents/skills/keel-spec-ui/SKILL.md`。
- 整页 CRUD、列表、表单、左树右表分别读取 `.agents/skills/keel-ui-business-page-generation/SKILL.md`、`.agents/skills/page-list-module/SKILL.md`、`.agents/skills/page-form-module/SKILL.md`、`.agents/skills/ktree-usage/SKILL.md`。
- 主题、导出、原型还原分别读取 `.agents/skills/theme-token-usage/SKILL.md`、`.agents/skills/file-export-download/SKILL.md`、`.agents/skills/prototype-page-acceptance/SKILL.md`。
- 已有微应用工程配置、环境变量、多路代理与宿主联调排查读取 `.agents/skills/keel-project-config/SKILL.md`。
- 重型扩展、表单内核、v3 迁移分别读取 `.agents/skills/keel-heavy-extensions/SKILL.md`、`.agents/skills/keel-formily-kernel/SKILL.md`、`.agents/skills/keel-v3-migration/SKILL.md`。

- Spec-First 集成前对照 `.agents/skills/keel-spec-ui/references/surface-contract.json`，在微应用根目录运行 `pnpm exec keel-mcp surface --consumer . --check --contract-version 1.0.0 --require-capability preview --json`。领域包模式追加 `--import-mode domain`。缺包、版本不匹配或能力缺失时停止集成。
