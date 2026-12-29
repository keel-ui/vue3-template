---
name: keel-create-microapp
description: 初始化或新建 Keel 微应用子工程的官方脚手架统一入口，支持固定模板版本生成，在线环境优先通过 CLI（npx @keel-ui/create@4）快速生成微应用骨架，脱机离线、网络受限、无外网访问或无 npm 连通性时直接执行本地内置脚本 scripts/create.mjs 搭建 qiankun 子应用；已有工程开发业务页面请用 keel-ui-business-page-generation，已有工程配置调优请用 keel-project-config。
---

# 创建 Keel 微应用工程

> [!NOTE]
> 本 Skill 统一覆盖在线与离线两种微应用创建方式：
> - **在线环境（推荐）**：直接调用官方 CLI `npx @keel-ui/create@4` 交互/参数化生成；
> - **离线或受限网络**：回退使用内置单文件打包脚本 `scripts/create.mjs`（依赖内联 `scripts/core.bundle.mjs`，离线可用）。

## 触发条件

- 从零初始化全新 Keel 微前端子应用工程（qiankun 子应用骨架）。
- 处于离线网络、局域网或无法直接访问 npm 仓库，需要使用内置脚本 `scripts/create.mjs` 初始化本地项目。
- 需要配置 qiankun 激活路由、Vite 端口、API Base 和本地代理。

## 不适用场景

- 升级已有 v3 应用到 v4 时，先运行 `npx @keel-ui/codemod v3-to-v4 --dry-run`，按 `/guide/migration-v4` 审阅改动与人工复核项。禁止覆盖已有目录或用 `--upgrade` 代替跨主版本迁移。
- 在已有微应用中新建业务页面：使用 `../keel-ui-business-page-generation/SKILL.md`。
- 在已有微应用中修改本地端口、配置 `packages/.env*` 环境变量、扩展多路后端代理（`overrides.server.proxy`）或排查 qiankun 宿主联调接口 404：使用 `../keel-project-config/SKILL.md`。
- 只创建单个 Vue 组件或只修改业务样式。
- 用户要求创建 GitLab 远程仓库、推送代码或触发 CI/CD；本 skill 与 CLI 只生成本地骨架，部署与远端请配合雨燕平台。

## 硬约束（禁止/必须）

- 必须收集并验证：应用英文名 `appName`、中文名 `appNameZh`、激活路由 `activeRule` 和最终目标父目录。
- `appName` 必须以小写字母开头，仅包含小写字母、数字和中划线，且不能以中划线结尾（例如 `order-center`、`crm`）。
- `activeRule` 统一对齐雨燕规范：必须是以 `/` 开头的单段路径，推荐小驼峰命名（如 `/orderCenter`），短横线兼容（如 `/order-center`）；默认由 `appName` 自动推导为小驼峰。
- 必须向用户展示最终绝对路径 `<targetDir>/<appName>`；目标已存在时必须停止，退出码 3，禁止覆盖。
- 优先推荐调用 CLI 方式：`npx -y @keel-ui/create@4`；在完全离线或无 npm 环境下回退使用内置脚本 `node .agents/skills/keel-create-microapp/scripts/create.mjs`。
- 真正拉取模板前必须先使用相同参数追加 `--dry-run`，确认参数、缓存边界和最终路径。
- 模板缓存必须位于系统临时目录且名称以 `keel-frontend-template` 开头；脚本不得对任意用户目录执行 `reset --hard` 或 `clean -fd`。
- 新建应用默认使用 GitHub 私有仓库 `https://github.com/keel-ui/vue3-template.git` 的 `v4` 分支和 CLI 内置的固定提交。`@keel-ui/*` 已发布至公网 npmjs，先核对 npm 包源（公网或团队镜像）和私有模板仓库的 Git 读取权限。使用自定义源时，按用户提供的 `--template-url` 或 `KEEL_FRONTEND_TEMPLATE_URL` 取值，不得自行替换地址。
- 已生成的官方 v4 项目从本工程执行离线脚本时，默认使用脚本所在项目 `.keel-template.json` 记录的官方 v4 提交，连续创建保持同一版本。离线缓存须已包含该提交。显式传入的 `--template-commit` 优先，独立安装的 Skill 使用内置提交。
- 明确需要 v3 时，追加 `--ui-generation v3`，官方模板默认跟随 `main`。单独传 `--template-branch main` 会与默认 v4 代际冲突。组件库与模板仓各自的 `branch-3.0` 保存升级前快照。两代模板使用独立缓存，禁止混用锁文件。
- 官方仓库非标准分支必须显式指定代际。自定义源未指定代际时仅适用于 v3。自定义 v4 模板需传入 `--ui-generation v4` 和 `--template-commit`，使用该源已核对的完整 40 位 SHA。v4 禁止使用 `--latest-template`。
- 可选参数默认值：`port` 默认从 8081 起向上探测首个空闲端口；`activeRule` 默认由 `appName` 推导小驼峰（驼峰不合法时退回短横线，如 `app-1 → /app-1`、`crm2 → /crm-2`）；`apiBase` 默认为 `/api${activeRule}`；`proxyTarget` 优先级为 `--proxy-target` > `KEEL_PROXY_TARGET` 环境变量 > 常量预设。
- CLI 的 `--json` 输出中 stdout 只有一行 JSON，日志在 stderr；解析结果时只读 stdout。拼错的参数（如 `--dryrun`）会直接退出码 2，不要靠猜测重试。
- 默认沿用模板内的 `pnpm-lock.yaml` 和已提交的 AI Skills。用 CLI 的 `--dry-run --json` 核对 `resolved.uiGeneration`、`resolved.templateBranch`、`resolved.templateCommit` 与 `targetPath`。官方 v4 应返回 `v4`、`v4` 和完整的 40 位 SHA。预检只检查参数与路径，实际生成时才校验模板依赖与锁文件。
- 需要可复现的计划时，官方 v4 可直接加 `--plan-out plan.json`，v3 需先用 `--template-commit` 固定提交。使用同一 CLI 版本执行 `--apply plan.json --dry-run` 复查，再执行 `--apply plan.json`。计划不能混入追新选项。
- 用户明确要求升级依赖或同步规则时，分别使用 `--sync-deps` 检查同主版本 Keel 依赖升级或 `--skills` 联网同步最新 Skills。升级失败先检查返回的 warnings、锁文件和已生成路径，避免重复创建。已有项目升级或回滚时，`--upgrade` / `--apply-upgrade` / `--rollback-upgrade` 默认均为只读预检（`--dry-run` 严格零写入，禁止与 `--upgrade-plan-out` / `--journal-out` 混用；计划与回滚日志输出路径必须位于目标项目外部且不得覆盖已有文件；`--doctor-report` 须为合法的 3.4 体检报告 JSON），确认后显式追加 `--yes` 执行。
- 没有用户明确授权时，不得擅自执行安装依赖、初始化 git、启动服务、创建远程仓库或推送代码。

## 标准代码骨架

### 推荐调用方式（CLI 优先）

```bash
npx -y @keel-ui/create@4 "<appName>" \
  --name-zh "<appNameZh>" \
  --target-dir "<targetDir>" \
  --yes \
  --json
```

- 需指定非默认路由或端口时：追加 `--active-rule "</customRoute>"` 或 `--port <port>`。
- 需传递接口前缀或代理目标时：追加 `--api-base "</api/path>"` 或 `--proxy-target "<http://url>"`。
- 预检模式：追加 `--dry-run`。

### 离线后备脚本调用方式

先核对本地 `@keel-ui/skills` 版本。以下行为适用于 4.x 内置脚本，旧脚本的默认模板可能不同。先加 `--dry-run` 核对输出中的模板提交和路径，确认后再生成。完全离线时 `--offline` 需要已有对应提交的模板缓存，不能与 `--openapi-url` 一起使用。使用本地 Git 地址首次创建可去掉 `--offline`。

```bash
node .agents/skills/keel-create-microapp/scripts/create.mjs \
  --name "<appName>" \
  --name-zh "<appNameZh>" \
  --target-dir "<targetDir>" \
  --offline
```

## 交付检查清单

- [ ] 必填参数、默认值推导与最终绝对路径已向用户确认。
- [ ] 目标项目原先不存在，未覆盖用户文件。
- [ ] 模板缓存路径通过安全校验，已有缓存的 remote 与请求模板一致。
- [ ] 脚手架进程退出码为 0，生成目录与 `package.json` / `micro-config.json` 存在。
- [ ] 核对生成的 `.keel-template.json` 中的 `uiGeneration`、`templateCommit`、锁文件摘要与 Skills 版本，官方稳定模板应保留原锁文件。
- [ ] 中文名、描述、激活路由（符合驼峰规范）、端口、API Base 和代理配置正确。
- [ ] 未擅自执行安装、启动、推送或 CI 操作。
- [ ] 创建完成后如需调整端口、多服务真实代理、`.env.development.local` 或排查宿主联调，引导转入 `../keel-project-config/SKILL.md`。

## 失败兜底策略

- 本地脚本缺失时：若执行 `scripts/create.mjs` 前发现对应文件在项目或全局不存在，必须提示用户运行 `npx -y @keel-ui/skills-cli sync` 安装官方 Skills（或使用 `npx @keel-ui/create@4`），并立即终止；**严禁自行编写临时替代脚本**。
- 参数不完整或不合法时，输出明确中文原因及示例（退出码 2），不带错误默认值继续。
- 目标目录已存在时立即中止（退出码 3），提示更换目录或应用名。
- 模板缓存不是期望的 Git 仓库或 remote 不一致时，报告冲突并换用新的安全缓存路径，不清理原目录。
- 模板拉取或脚手架失败时，保留完整错误和已生成路径，不在不明状态下反复覆盖重试。
- 模板拉取失败（退出码 5）时，把报错中的诊断原样转告用户：默认模板检查能否访问 GitHub，自定义或私有模板检查对应地址可访问性与账号权限（推荐配置 Git 凭据管理器或 SSH），超时可通过 `KEEL_CREATE_GIT_TIMEOUT_MS` 调整或使用 `--prefer-offline`。
