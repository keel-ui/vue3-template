# vue3-template

Vue 3 微应用模板，同一份源码可接入 qiankun 门户或独立部署。应用使用 Keel UI v4、Antdv Next、Pinia、Vue Router 和 Orval。生产构建使用 Vite 8.4.2，TypeScript 6 覆盖业务代码和 Vite 配置，默认兼容目标为 Chrome 90。若已确认终端范围，可在两种生产模式中使用 `VITE_BROWSER_TARGET=baseline-widely-available`。

浏览器测试与预算检查共用默认路由。只有默认入口仍是 `src/views/Demo/index.vue` 时才检查示例表格和表单。替换为业务页面后，测试继续检查挂载、主题、语言和路由同步。需要鉴权或调用后端时，用 `BROWSER_TEST_PATH=/login pnpm test:browser` 选择无需真实接口的本地页面，测试不会访问业务服务。

## 运行模板

使用 `.node-version` 或 `.nvmrc` 指定的 Node 24.24.0，包管理器按根目录 `package.json` 的 `packageManager` 固定为 pnpm 12.28.0。`@keel-ui/*` 系列包均已公开发布至 npmjs（`https://registry.npmjs.org/`），无需额外鉴权即可直接安装（如使用企业内部镜像，按需在用户环境或 CI 凭据管理中配置）。

```sh
node -v
pnpm -v
pnpm install --frozen-lockfile
pnpm dev
```

用浏览器访问 [本地微应用](http://localhost:8081/subApp/dataSource/)。模板默认路由为 `/table`，示例位于 `packages/src/views/Demo/`。新建项目使用生成时指定的端口和激活路径。

## 从模板生成新项目

推荐使用 `@keel-ui/create@4`，官方默认入口固定到已验收的 v4 模板提交。旧版 CLI 使用的 `main` 保持 v3，`branch-3.0` 保留迁移前快照。不要将 v3 的锁文件复制到 v4 工程。

已有项目先在独立迁移分支执行 `npx @keel-ui/codemod@3.2.0 v3-to-v4 --dry-run`。按[迁移指南](https://github.com/keel-ui/keel-ui/blob/main/docs/guide/migration-v4.md)核对导入、工程包、实例生命周期和锁。业务接口与权限逻辑按原应用保留。跨异步请求的实例归属见 [API 接入说明](packages/src/api/README.md)。

若要直接验证当前检出的模板，可在模板根目录执行以下命令，目标目录应尚未存在。

```sh
node scripts/create-microapp.mjs \
  --name quality-app \
  --target-dir ../ \
  --port 8082 \
  --active-rule /subApp/quality-app \
  --api-base /api/quality-app \
  --skip-skills

cd ../quality-app
pnpm install --frozen-lockfile
pnpm check:agents
pnpm check:skills
pnpm dev
```

模板脚本保留根目录锁文件。默认沿用模板里的 Skills。传入 `--skills` 可从 npm 源同步最新规则，`--skip-skills` 优先沿用模板副本。如需主动刷新 Keel 依赖，先核对模板脚本的 `--latest-deps` 选项，再检查依赖清单和锁文件差异。脚手架专用脚本会从生成项目移除。

## 开发约定

| 工作 | 入口与约定 |
| --- | --- |
| 路由与页面 | 在 `packages/src/router/index.ts` 用动态导入声明路由。`views/<模块>/index.vue` 只组合 Hooks 和模板，控制在 150 行内。配置放 `constant.ts`，类型放 `types.ts`，样式在 scoped Less 块引入 `style.less`。 |
| 轻量组件 | Keel v4 采用「1 + 3」。默认从 `@keel-ui/components` 具名导入 13 个轻量组件中需要的组件和类型。表格用 `KTable`，表单用 `KFormily` 和 JSON Schema。 |
| 重型扩展 | `@keel-ui/monaco`、`@keel-ui/echarts`、`@keel-ui/office-preview` 各自独立安装，按功能使用 `defineAsyncComponent` 懒加载，避免在启动阶段挂载。 |
| 样式与主题 | `packages/src/styles/entry.css` 是全局样式入口，由 HTML 加载一次。`packages/src/store/theme.ts` 处理主题变量，页面复用语义 Token。 |
| 门户集成 | `packages/src/main.ts` 调用 `@keel-ui/app-runtime` 的 `bootstrapMicroApp`。生命周期、路由基路径和宿主参数类型 `MicroAppLifecycleProps` 由运行时包提供。 |

新增页面前核对已安装版本的公开导出和 Keel MCP 消费契约。开发规范见 [AGENTS.md](AGENTS.md)。`.agents/skills` 是同步产物，需更新时在根目录执行 `pnpm sync:skills` 并检查差异。

### 生成接口客户端

创建时可传入 `--openapi-url` 下载 OpenAPI 3 或 Swagger 2 的 JSON 契约。下载失败、响应无法解析或缺少 `paths` 对象时，脚本会在创建目录前停止。成功时会保存原文，仍须运行下方生成命令。

已有项目用后端提供的契约更新 `openapi/openapi.json`，核对 `orval.config.ts` 的输出模块、命名和拦截器配置，然后执行以下命令。

```sh
pnpm generate:api
pnpm type-check
```

Orval 8 使用 `axios-functions` 生成具名函数，并保留 `getApiApi()` 兼容入口。请以实际生成的导出为准。模板中的分页函数接收分页参数。

```ts
import { pageQualityRule } from '@/api'

const page = await pageQualityRule({ pageIndex: 1, pageSize: 20 })
```

禁止手改 `packages/src/api/generated/`。`api/mutator.ts` 统一处理请求、业务错误和大数字，长整型主键按字符串传递。新增契约模块时同时检查 `packages/src/api/index.ts` 是否已导出。

## 工程配置与本地联调

日常开发与多服务联调直接走真实 HTTP 转发，不依赖 Mock 响应。常用配置入口如下：

| 需求 | 修改位置 | 说明 |
| --- | --- | --- |
| 修改本地端口 | `packages/vite.config.ts` 的 `port` | 同步核对 `micro-config.json` 与宿主注册地址 |
| 修改默认接口前缀 | `packages/.env.*` 的 `VITE_API_BASE_URL` | 同时影响 Axios `baseURL` 与默认开发代理 key；避免设为会截走子前缀的父路径 |
| 修改默认后端目标 | `packages/.env.development.local` 的 `VITE_PROXY_TARGET` | 个人本地覆盖不入库，改动 `.env*` 后需重启 `pnpm dev` |
| 接入多个后端服务 | `packages/vite.config.ts` 的 `overrides.server.proxy` | 直接填写开发目标地址即可生效；如需按开发者覆盖再改读 `packages/.env.development.local` |
| 转发前路径重写 | `overrides.server.proxy[rule].rewrite` | Vite 使用 `rewrite: path => ...`，注意保留查询串与边界路径 |
| qiankun 宿主联调 | `packages/.env.*` 的 `VITE_SUB_APP_NAME`、`VITE_ACTIVE_RULE` | 嵌入宿主时相对路径请求发往宿主 origin，由宿主代理或网关转发，不经过子应用 Vite 代理 |
| 生产部署产物 | 根目录运行 `pnpm build` | 产出 `packages/dist/`（含 `keel-vite postbuild` 预压缩与 4MB 预算检查），生产接口转发与 TLS 由网关负责 |

### 多服务联调最短示例

无需额外新建 `.env.development.local`，直接在 `packages/vite.config.ts` 的 `defineKeelViteConfig({ ... })` 中通过 `overrides` 声明目标地址（仅在本地开发生效，不影响生产 `pnpm build`）：

```ts
overrides: ({ command, isPreview }) => {
  if (command !== 'serve' || isPreview) return {};

  return {
    server: {
      proxy: {
        '^/api/v1(?:/|[?]|$)': {
          target: 'http://127.0.0.1:9001',
          changeOrigin: true,
          // 后端无前缀时启用 rewrite：
          // rewrite: (path: string) => path.replace(/^\/api\/v1(?=\/|[?]|$)/, '') || '/',
        },
        '^/api/v2(?:/|[?]|$)': {
          target: 'http://127.0.0.1:9002',
          changeOrigin: true,
        },
      },
    },
  };
},
```

- 如需不同开发者指向各自本机或测试地址且不改 `vite.config.ts`，可将 `target` 改为 `env.VITE_PROXY_V1_TARGET?.trim() || 'http://127.0.0.1:9001'`，再在 `packages/.env.development.local` 中覆盖（所有 `VITE_*` 均视为公开配置，切勿写入密钥）。
- 默认代理规则按顺序排在最前；若 `VITE_API_BASE_URL=/api`，会提前截走 `/api/v1` 与 `/api/v2`。
- 普通字符串前缀按 `startsWith` 匹配（`'/api/v1'` 会误命中 `/api/v10`），建议使用正则精确边界。
- 发起跨前缀请求时核对浏览器实际 Request URL，防止 Axios `baseURL` 与接口路径拼接重复（如 `/api/myApp/api/v1/orders`）。
- 完整选项表、合并语义、路径重写、Axios 链路、Cookie/WS/HTTPS、qiankun 宿主与排障见官方指南：
  - [工程配置总览](https://keel-ui-docs.wangyc9059.workers.dev/guide/project-config)
  - [环境变量与模式](https://keel-ui-docs.wangyc9059.workers.dev/guide/project-env)
  - [开发代理与多服务联调](https://keel-ui-docs.wangyc9059.workers.dev/guide/dev-proxy)

## 验证与构建

从仓库根目录执行。日常检查使用只读的 `pnpm lint:check`，`pnpm lint` 和 `pnpm lint:fix` 会改写源文件。

| 命令 | 用途 |
| --- | --- |
| `pnpm check:agents`、`pnpm check:skills` | 检查规则、目录与 Skills 映射 |
| `pnpm type-check`、`pnpm check:i18n` | 检查类型和国际化资源 |
| `pnpm verify` | 开启循环依赖检查，依次执行 Lint、格式校验和类型检查 |
| `pnpm test` | 路由桥接、架构、样式、预算、ESLint 与 Orval 契约测试 |
| `pnpm test:browser` | 验证独立页面与模拟门户的生产产物，运行前用 `pnpm exec playwright install chromium` 安装浏览器 |
| `pnpm build:ci` | 执行 `verify` 后构建微应用；常规 CI 或容器部署使用 `pnpm build` |
| `pnpm build`、`pnpm build:standalone` | 分别生成微应用、独立部署产物，含预压缩和默认页预算检查 |

两种构建都会覆盖 `packages/dist/`，比较时请先保存各自的 `page-budget.json`。两种模式的默认页原始资源上限均为 4,000,000 字节。详见[性能验收](PERFORMANCE.md)和[兼容性设计](docs/architecture/performance-and-compatibility.md)。

## 门户与独立部署

下表使用模板默认值。新建项目以 `packages/.env.*` 和 `packages/vite.config.ts` 为准。`VITE_SUB_APP_NAME` 对应宿主注册名称，`VITE_ACTIVE_RULE` 对应浏览器路由前缀。

| 场景 | 环境文件 | HTML 与静态资源根路径 | 浏览器页面示例 |
| --- | --- | --- | --- |
| 本地开发 | `.env.development` | `/subApp/dataSource/` | `/subApp/dataSource/table` |
| 门户集成 | `.env.production` | `/dataSource/` | `/subApp/dataSource/table` |
| 独立部署 | `.env.production.standalone` | `/` | `/table` |

门户配置生产入口时使用资源根路径，门户自身负责激活路径的刷新回退。独立部署使用 History 路由，服务器需将页面深链接回退到 `/index.html`。两种产物均保留 qiankun 生命周期。`VITE_STANDALONE_LAYOUT` 控制脱离宿主运行时的导航布局。

开发代理将 `VITE_API_BASE_URL` 前缀转发至 `VITE_PROXY_TARGET`。生产环境由网关配置接口转发、TLS 和必要的跨域规则。所有 `VITE_*` 均视为公开配置。

### 可选的静态镜像

公网 npmjs 零配置即可直接构建静态镜像；如使用企业私有源，可通过 [BuildKit secret](https://docs.docker.com/build/building/secrets/) 仅在下载依赖时挂载只读 [pnpm 认证文件](https://pnpm.io/npmrc)（`required=false`），切勿将凭据写入构建参数、环境文件或镜像层。

```sh
# 公网默认构建（零凭据）
docker build --build-arg BUILD_MODE=micro -t quality-app:micro .
docker build --build-arg BUILD_MODE=standalone -t quality-app:standalone .

# 私有源按需挂载认证文件
docker build --secret id=pnpm_auth,src="$PNPM_AUTH_FILE" --build-arg BUILD_MODE=micro -t quality-app:micro .
```

镜像用非 root Nginx 在容器内监听 `3100`，从构建后的启动样式 URL 读取实际部署前缀，支持字母、数字、下划线和连字符组成的多级目录。默认模式为 `micro`。网关需原样保留资源路径，并将 `/api/` 交给后端服务。镜像仅提供静态文件，支持 gzip 静态协商，未内置后端或 Brotli 服务模块。
