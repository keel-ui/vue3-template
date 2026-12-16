# 新一代 Keel 微应用工程基线

目标为新应用切换到 Node 24、Vite 8、TypeScript 6、ESLint 10，继续支持 Chrome 90、独立运行和现有门户。升级之前记录原测试和构建预算。项目生成固定依赖组合，升级须可预览，默认使用已验证的锁文件。

范围包括工程配置和依赖清单、锁文件、CI、部署、文档、脚手架、构建与测试脚本、API 生成配置、应用启动、路由、主题、语言和微应用适配。按已确认的升级方案分阶段实施。保留原有业务行为、认证约定和接口签名，不改 mutator 核心、OpenAPI 输入或手工编辑生成文件，不改存量应用。

验收包括类型、Lint、Skills、路由与性能测试、双模式构建、样式与懒加载检查、客户端生成和真实新建项目。区分本地宿主夹具、真实门户与旧版浏览器验收，记录未覆盖项。

## 2026-12-16 本地验收记录

模板基于 `285dc3f`，配套的 Keel UI 工作树基于 `e8e88dc`。这些提交用于标识本次工作的起点。两仓升级尚在工作树中，正式创建工具仍固定到原模板提交。

### 已验证的组合

- 使用 Node 24.24.0 和 pnpm 12.28.0 冻结安装。应用锁定 Vite 8.4.2、TypeScript 6.0.2、vue-tsc 3.4.1、ESLint 10.17.0、Pinia 4.1.0、vue-i18n 11.5.0 及 Orval 8.53.0。Node 26.15.0 另作兼容验证。
- 模板锁定已发布的 Components 3.3.0 和 Router 4.6.5。当前已发布的 Hooks 仅声明支持 Router 4。跨仓验收在临时项目内安装本轮 12 个 Keel 包，用 Router 5.7.1 验证下一组合。两套依赖分开检查，模板没有覆盖已发布包的 peer 限制。
- 业务代码与 Vite 配置均通过类型检查，Lint 包含循环依赖检查。检查了 19 项 Skills 和三语 102 个词条。Node 24 和 26 各通过 25 项测试，其中 4 项仅在模板仓库运行，生成项目执行其余 21 项。
- 创建脚本在写入目标目录前拦截 HTTP 失败、非 JSON 和缺少 `paths` 的契约。成功下载时保留原始长整数示例。创建计划在离线模式拒绝远端契约。在临时源仓不可访问的情况下用缓存执行 `--apply --offline`，锁文件摘要一致，pnpm 冻结离线安装成功。
- API 通过 Orval 命令生成，具名函数与 `getApiApi()` 兼容入口指向相同函数。下载类型保留 Blob 和响应头，未改请求或响应拦截逻辑。已在生成项目重新生成并与模板对照。
- Playwright 使用本地 Chromium 验收独立部署和模拟门户。覆盖挂载、主题和语言切换、样式复用、路由、卸载与再次挂载。另用 `BROWSER_TEST_PATH=/login` 验证脱离 Demo 的路径。

### 组件库与部署检查

- Keel UI 的 `pnpm quality` 通过。Vitest 5.1.2 覆盖 171 个文件、1,676 项测试。行、分支、函数和语句覆盖率分别为 88.28%、75.04%、83.21%、85.41%。覆盖率文档与 Vitest 共享 78%、72%、72%、78% 四项门槛。强制仅使用源码的解析路径也独立通过 OpenAPI 到 Vue 类型检查。
- 12 个包的 tarball 均通过声明、导出和样式检查。Node 24 和 26 分别验证了 Core 搭配 Router 4 及 Components 搭配 Router 5 的独立消费。应用与组件构建使用 Vite 8.4.2，库的文档站由 VitePress 1.6.4 自带的 Vite 5.4.21 构建。
- 生成项目安装候选包后，移除安装凭据并按许可执行 `pnpm rebuild --pending`。可选的 Office Preview 依赖 `@vue-office/excel@1.7.14`，该版本的安装脚本负责选择 Vue 入口。跨仓测试逐个比对脚本与样式和 Vue 3 版本的摘要。默认项目不安装这个扩展。
- 本地开发服务验证了根路径跳转、示例表格和带查询参数的登录页。程序化关闭 Vite 后，Mock 插件默认的文件监听器仍会保持进程，本次自动测试通过 `VITE_DISABLED_WATCH_MOCK=true` 复验退出。日常开发仍保留 Mock 文件监听。
- 对下表中前四套模板锁文件产物单独运行了 Dockerfile 中生成站点目录和 Nginx 配置的 Node 脚本，输出重定向至临时目录。已核对入口 CSS、压缩文件、路由回退及拒绝错误模式，尚未实际构建镜像。
- 非阻断提示包括 happy-dom 模拟 iframe 和跨域请求的诊断、Skills 扫描的 4 条 `.npmrc` 提示（0 个严重项），以及 pnpm 报告未匹配依赖的 `@scarf/scarf` 禁用规则。

### 默认页资源

按构建图和 manifest 去重统计默认页依赖，单位为字节。两种构建的原始资源上限均为 4,000,000。旧版统计口径与本次不同，未计算同比降幅。

| 依赖及构建目标                        | 部署模式 |  原始大小 |    gzip |  Brotli |
| ------------------------------------- | -------- | --------: | ------: | ------: |
| 模板锁文件，Node 24，Chrome 90        | 微应用   | 3,205,956 | 888,836 | 776,422 |
| 模板锁文件，Node 24，Chrome 90        | 独立     | 3,240,376 | 902,010 | 788,743 |
| 模板锁文件，Node 26，现代浏览器       | 微应用   | 3,186,644 | 884,028 | 771,090 |
| 模板锁文件，Node 26，现代浏览器       | 独立     | 3,220,727 | 897,090 | 784,065 |
| 候选包与 Router 5，Node 24，Chrome 90 | 微应用   | 3,244,851 | 901,586 | 788,716 |
| 候选包与 Router 5，Node 24，Chrome 90 | 独立     | 3,279,316 | 914,767 | 801,126 |

构建仍提示部分 JS 块超过 500 kB。未放宽提示阈值。压缩体积只说明静态资源大小，实际加载耗时和低配终端交互需要在目标环境采样。

### 复验命令

在模板根目录运行。两次构建共用输出目录，需分别保存 `packages/dist/page-budget.json`。使用 Node 26 复验现代目标时，先设置 `VITE_BROWSER_TARGET=baseline-widely-available`。

```sh
pnpm install --frozen-lockfile
pnpm peers check
pnpm generate:api
pnpm type-check
pnpm lint:check
pnpm check:skills
pnpm check:agents
pnpm check:i18n
pnpm verify
pnpm test
pnpm build
pnpm build:standalone
pnpm test:browser
BROWSER_TEST_PATH=/login pnpm test:browser
```

在相邻的 Keel UI 仓库中依次运行。需要已安装的本地浏览器和私有包只读权限。

```sh
pnpm quality
pnpm test:template-consumer --template-dir ../vue3-template --browser
```

### 正式切换顺序

1. 先验收并发布支持 Router 5 的 Keel 包。组件 API 快照变化要求至少 minor，提交后须按最终差异重跑版本预检。
2. 模板安装正式包，再切换 Router 5，更新锁文件并复验双模式。用真实门户、后端、目标浏览器及 Docker 镜像补验部署环境。本轮仅完成本地模拟宿主，Docker 守护进程未运行。
3. 提交模板后选定已审核的完整 SHA，执行跨仓 CI。将创建工具的 `DEFAULT_TEMPLATE_COMMIT` 更新为该 SHA，重建离线 Skill 并复验后发布。临时验收快照不用于发版。存量 YSS 应用不随本次变更升级。

## 2026-12-16 正式包切换复验记录

- 已切换至 GitHub Packages 正式包：`@keel-ui/components@3.4.0`、`@keel-ui/hooks@3.2.0`、`@keel-ui/tokens@3.1.0`、`@keel-ui/utils@3.0.1`、`@keel-ui/skills-cli@3.2.1`、`@keel-ui/skills@3.6.0` 与 `vue-router@5.7.1`，无本地路径、候选包或临时 overrides。
- Node 24.24.0 / pnpm 12.28.0 下 14 项验收命令全部通过（冻结安装、peer 校验、Orval 生成、类型、全量循环依赖 Lint、Skills/Agents/i18n、25 项测试、双模式构建与 Chromium 浏览器回归含 `/login` 路径）。
- 正式依赖默认页体积（Node 24，Chrome 90，上限 4,000,000）：微应用原始 `3,244,863` / gzip `901,589` / Brotli `788,690`；独立部署原始 `3,279,321` / gzip `914,773` / Brotli `801,060`。构建仍有部分 JS 块超过 500 kB 的提示，未放宽阈值。
