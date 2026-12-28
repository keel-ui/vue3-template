---
name: keel-v3-migration
description: 将 Keel 2.x 工程迁移到 v3，执行 v2-to-v3 codemod、确认废弃子路径和包拆分、替换外部 Formily、设计 Token 与安装兼容，完成升级回归验收与当前依赖版本盘点，覆盖已有业务工程。
---

# Keel v2 → v3 迁移

## 触发条件

用户明确要从旧版迁移到 v3、运行 codemod 或修复 v3 后的导入、样式与表单构建错误。

## 不适用场景

- 常规依赖风险盘点使用 [依赖体检](../keel-dependency-doctor/SKILL.md)。
- **v3 → v4 底座迁移（Ant Design Vue 4 → Antdv Next）**：严禁把 `npx @keel-ui/codemod v2-to-v3` 用于 v4 迁移（反例：在 v3 工程上误跑 `v2-to-v3` 或在未迁完时混装 `ant-design-vue` 与 `antdv-next`）。v3 → v4 必须核对 `get_consumption_contract` / `keel://contract/v4`，先执行 `npx @keel-ui/codemod v3-to-v4 --dry-run` 审阅确定性导入改写与人工核查清单（Drawer `width -> size`、Modal/Drawer `destroyOnClose -> destroyOnHidden`、Select/TreeSelect `dropdownClassName -> classes.popup.root`、槽位及 `.ant-*` 选择器），并参照 `/guide/migration-v4` 整组升级与回退。

## 硬约束（禁止/必须）

1. 记录工作区状态、锁文件和实际已安装版本，核对 `get_consumption_contract` 的源版本及 v3 输出。
2. 先用 `npx @keel-ui/codemod v2-to-v3 --help` 核对已安装 CLI 的参数，再用 dry run 预演，逐项审阅计划后应用。交付保持原有未提交改动。
3. 从构建配置移除已退役的 `@keel-ui/components/vite`。将退役 `@keel-ui/theme` 消费迁到 `@keel-ui/tokens`。聚合包移除的重型入口改为所属领域包，手工核对副作用样式和懒加载边界。
4. 通过 `keel://formily/kernel` 的迁移映射将旧 `@formily/*` 依赖替换为 Keel 自研内核或 Vue 绑定层，逐项核对自定义适配器和表达式。
5. 用 `diagnose-deps.mjs`、`resolve_keel_imports` 和 `validate_keel_code` 审核目标代码，变更 Schema 时运行 `verify_formily_schema`。保留日志与无法机械迁移的配置清单。

## 标准代码骨架

```bash
npx @keel-ui/codemod v2-to-v3 --dry-run
```

## 交付检查清单

- 对比升级前后路由、列表分页、Formily 回填及联动、暗色主题和重型扩展的首次加载。
- 运行项目类型检查、构建和测试，确认锁文件及实际解析出的依赖版本一致。

## 失败兜底策略

- 先保留并审阅 dry run 结果。复杂应用的别名导入、运行时注册和自定义接入按实际锁文件逐项验证。
