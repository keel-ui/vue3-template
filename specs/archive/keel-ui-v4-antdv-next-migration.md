# Spec: Phase 5A · Keel UI v4（Antdv Next）微应用模板正式接入与双模式回归

> 本合同遵循 `T/AGENTS.md` 与 `specs/TEMPLATE.md` 边界，验收完成后将归档至 `specs/archive/`。

---

## 1. 任务背景与目标

将 `vue3-template`（独立微应用参考模板，基线 HEAD `b68f0a88514740c77ad8aabe13864e34313bd9dc`）从 `ant-design-vue@4.x` / `@ant-design/icons-vue@7.x` 迁移至 Keel UI v4 候选底座（`antdv-next@^1.8.7`、`@antdv-next/icons@^1.1.2`、`dayjs@^1.11.23`），接入 Phase 1 实例隔离、焦点回退、样式容器与实例级消息/确认服务，并在隔离候选副本中完成双模式 `postbuild`、预算对照、真实 Chromium 回归、13 控件密集页冷暖启动、本地 qiankun 双应用共存以及脚手架/Surface 消费核验。

## 2. 明确可修改范围（白名单）

- `specs/keel-ui-v4-antdv-next-migration.md`（验收后归档至 `specs/archive/`）
- `AGENTS.md`、`package.json`、`packages/package.json`
- `.agents/skills/**`、`.agents/rules/keel-ai-skills.md`、`.cursorrules`（由本地候选 `K/packages/skills` 同步，不触碰全局 IDE 目录）
- `packages/src/main.ts`、`packages/src/App.vue`、`packages/src/app.less`
- `packages/src/store/theme.ts`
- `packages/src/styles/index.less`
- `packages/src/locales/{antd.ts,reload.ts}`
- `packages/src/utils/message.ts`、`packages/src/api/errorHandler.ts`
- `packages/src/plugins/iconfont.ts`、`packages/src/router/index.ts`
- `packages/src/components/{LocalePicker/index.vue,LocaleSelect/index.vue,RecursiveMenu.vue}`
- `packages/src/layout/MainLayout.vue`
- `packages/src/views/{Demo/{index.vue,style.less},Exception404/index.vue,Login/{index.vue,style.less,hooks/useDevAuth.ts}}`
- `scripts/{keel-v3-architecture.test.mjs,eslint-contract.test.mjs,test-browser.mjs}`

## 3. 明确严禁修改范围（黑名单）

- ❌ `packages/src/api/mutator.ts`（全局网络与错误拦截器）
- ❌ `packages/src/api/generated/**`（Orval 生成文件）
- ❌ `packages/vite.config.ts`（本次无需修改模板构建配置，`@keel-ui/vite-config` 已承接单例 dedupe 与构建目标）
- ❌ `pnpm-workspace.yaml`（禁止写入本地 `overrides:` 或本机路径）
- ❌ 禁止修改用户全局 IDE 配置、禁止自行 `git commit` / `git push` / 发版

## 4. 需人工确认的操作（Hard Stops）

- [ ] 如需修改 `packages/vite.config.ts` 构建配置，须先输出 dry-run 方案确认（本次不修改）
- [ ] 提交 `T` 候选提交（`T_SHA`）与推送远端需人工另行授权
- [ ] 修改默认创建分支 `main` 指向 v4 需在架构验收与授权后执行

## 5. 验收标准清单（Checklist）

- [ ] 在隔离候选副本安装本地候选包（零 `ant-design-vue` / `@ant-design/icons-vue` 依赖与运行模块）
- [ ] `pnpm type-check`、`pnpm lint:check`、`pnpm check:skills`、`pnpm check:agents`、`pnpm test:contracts`、`pnpm test:router`、`pnpm test:performance` 全部 0 错误
- [ ] `pnpm build` 与 `pnpm build:standalone` 均执行 `keel-vite postbuild`，两模式默认页 raw 各 ≤ 4,000,000 B，静态链零重型运行时、旧库运行模块为 0
- [ ] `node scripts/test-browser.mjs --dist-root "$DIST" --extra-path /login` 通过，确认 Demo 分支、分页、三语言、暗色、重挂、失活隔离全部真实执行
- [ ] 额外完成 13 控件密集页冷暖启动与本地 qiankun 双应用共存回归，并执行脚手架/Surface 消费联调
- [ ] 回退路径：保持官方 v3 默认创建分支与基线 `b68f0a8` 不变，隔离副本可一键恢复整组 v3 依赖与模板
