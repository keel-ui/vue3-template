---
name: keel-project-config
description: 指导已有 Keel 微应用的 Vite 工程配置、环境变量与多服务本地联调，覆盖 defineKeelViteConfig 修改本地端口、packages/.env* 模式与覆盖优先级、overrides 扩展 server.proxy 新增 /api/v1 与 /api/v2 多路代理、路径 rewrite、代理请求走错后端与默认 /api 抢占排查、qiankun 宿主中接口 404 定位及根目录 pnpm build 产物边界；从零新建项目请用 keel-create-microapp，Orval 业务 Hook 集成请用 api-integration。
---

# 微应用工程配置与多服务联调

本 Skill 面向**已有** Keel UI v3 微应用（基于 `@keel-ui/vite-config` 与 `packages/vite.config.ts`），无需先联网或翻阅 `node_modules` 即可完成端口调整、环境变量配置、多路真实 HTTP 代理、路径重写与宿主联调定位。

> 详细边界与排障表按需查阅：
> - [代理合并、rewrite 与客户端链路边界](./references/proxy-and-client.md)
> - [环境变量、qiankun 宿主与部署排查](./references/env-and-host.md)

## 触发条件

- 修改已有微应用的本地开发端口（`port`）、`origin`、`subAppName`、`activeRule` 或预构建排除项（`optimizeDepsExclude`）。
- 配置或排查 `packages/.env*`、`packages/.env.development.local`、环境变量覆盖优先级与不同 `mode` 行为。
- 通过 `defineKeelViteConfig` 的 `overrides.server.proxy` 新增多路真实后端代理（例如 `/api/v1`、`/api/v2`）或路径 `rewrite`。
- 排查代理请求走错后端、默认 `/api` 抢占、浏览器请求路径重复拼接前缀、qiankun 宿主中接口 404、502、401 或返回 HTML。
- 核对根目录 `pnpm build` 生成 `packages/dist/` 的构建与网关转发边界。

## 不适用场景

- 从零初始化全新微应用工程：使用 `../keel-create-microapp/SKILL.md`。
- 编写 Orval 接口 Hook、处理 `mutator.ts` 错误提示或长整型精度：使用 `../api-integration/SKILL.md`。
- 生成 CRUD 列表、表单或左树右表页面：使用 `../keel-ui-business-page-generation/SKILL.md`。
- 组件主题变量与样式换肤：使用 `../theme-token-usage/SKILL.md`。
- 排查 `package.json` 依赖冲突或升级体检：使用 `../keel-dependency-doctor/SKILL.md`。

## 硬约束（禁止/必须）

- **真实 HTTP 转发，不走业务 Mock**：所有业务联调与验收均走真实 HTTP 转发；禁止为业务联调编写模拟响应或设计 Mock 切换流程。若历史 `packages/mock/` 拦截了真实接口路径，先核查冲突路径并记录证据，不擅改公共包默认值。
- **不新增不存在的公共 API**：禁止虚构 `proxies`、`proxy: false` 等配置项；多服务扩展一律通过 `defineKeelViteConfig({ overrides })` 传入 Vite 原生 `server.proxy`。
- **生产构建隔离开发代理**：在 `overrides` 回调中扩展本地多路代理或读取自定义开发变量前，必须先判断 `if (command !== 'serve' || isPreview) return {};`，确保本地代理配置不影响根目录 `pnpm build` 与 `pnpm preview`。
- **防止规则抢占与前缀误匹配**：默认 `[apiBase]` 排在 `server.proxy` 第一位且普通字符串按 `startsWith` 匹配。若默认 `VITE_API_BASE_URL=/api`，会提前截走 `/api/v1`、`/api/v2`；新增独立路径优先使用正则精确边界 `'^/api/v1(?:/|[?]|$)'`（避免 `/api/v1` 误命中 `/api/v10`）。
- **尊重客户端与构建红线**：禁止修改 `packages/src/api/mutator.ts` 核心拦截逻辑、禁止手改 `packages/src/api/generated/`、禁止绕过 `mutator` 使用原生 `fetch`；禁止覆盖 `build.manifest`、`build.cssCodeSplit` 或用 `manualChunks` 合并重型扩展。
- **统一部署构建入口**：微应用部署产物统一在**微应用仓库根目录**运行 `pnpm build` 生成 `packages/dist/`（内置 `keel-vite postbuild dist --max-bytes=4000000`），禁止用裸 `vite build` 或 `vite preview` 替代。
- **环境变量安全与目录**：`.env*` 必须放在 `packages/`（即 `appRoot`）而非仓库根目录；共用测试环境目标可直接写在 `overrides.server.proxy` 中，仅多人各自连接不同本机/私有后端时再按需通过 `packages/.env.development.local` 覆盖；所有 `VITE_*` 视为公开配置，严禁写入密钥、Token 或 Cookie；修改 `.env*` 后必须重启 `pnpm dev`。
- **传输与认证安全**：`changeOrigin: true` 不保证登录态生效；HTTPS 目标优先信任本机开发证书，禁止全局关闭 TLS 校验。

## 标准代码骨架

### 1. 多路代理最简配置（`packages/vite.config.ts`，无需新建 `.env.development.local`）

```ts
import { defineKeelViteConfig } from '@keel-ui/vite-config';

export default defineKeelViteConfig({
  root: import.meta.dirname,
  port: 8081,
  optimizeDepsExclude: ['@/api/generated/quality'],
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
});
```

### 2. 按开发者环境变量覆盖（可选）

仅当多人需指向各自本机或测试后端且不想改 `packages/vite.config.ts` 时，才在 `packages/.env.development.local`（不入库）补充自定义变量，并在 `overrides` 中提供默认回退地址：

```dotenv
# packages/.env.development.local（按需覆盖，不入库，切勿写入密钥）
VITE_PROXY_V1_TARGET=http://127.0.0.1:9001
VITE_PROXY_V2_TARGET=http://127.0.0.1:9002
```

```ts
overrides: ({ command, isPreview, env }) => {
  if (command !== 'serve' || isPreview) return {};

  return {
    server: {
      proxy: {
        '^/api/v1(?:/|[?]|$)': {
          target: env.VITE_PROXY_V1_TARGET?.trim() || 'http://127.0.0.1:9001',
          changeOrigin: true,
        },
        '^/api/v2(?:/|[?]|$)': {
          target: env.VITE_PROXY_V2_TARGET?.trim() || 'http://127.0.0.1:9002',
          changeOrigin: true,
        },
      },
    },
  };
},
```

### 3. 后端仅接收无前缀路径（`rewrite`）

```ts
'^/api/v1(?:/|[?]|$)': {
  target: 'http://127.0.0.1:9001',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/v1(?=\/|[?]|$)/, '') || '/',
},
```

### 4. 客户端跨前缀请求防重复拼接

当 `VITE_API_BASE_URL=/api/myApp` 且 Orval 生成的 `url` 为 `/api/v1/orders` 时，默认 Axios 实例会拼成 `/api/myApp/api/v1/orders`。先核对当前 Orval 生成函数是否透传第二个可选 `options` 参数（模板 `customInstance` 默认支持）：

- OpenAPI 路径已含完整前缀（`/api/v1/orders`）：传 `{ baseURL: '' }`，浏览器实际发出 `/api/v1/orders`。
- OpenAPI 路径不含服务前缀（`/orders`）：传 `{ baseURL: '/api/v1' }`，浏览器实际发出 `/api/v1/orders`。
- 多处复用时在 `packages/src/api/` 做薄包装，不手改 `generated/`、不绕过 `mutator`。

## 交付检查清单

- [ ] 如使用 `.env*` 覆盖，确认文件位于 `packages/` 目录而非仓库根目录，个人覆盖写入 `packages/.env.development.local` 且不含密钥。
- [ ] 确认默认 `VITE_API_BASE_URL` 不会抢先截走新增前缀；若无法避开 `/api`，已明确采用网关分流或逐项核实替代路径去向。
- [ ] 新增独立前缀使用正则精确边界，验证 `/api/v1`、`/api/v1?x=1`、`/api/v1/orders?id=1` 命中且 `/api/v10/orders` 不误命中。
- [ ] `overrides` 已用 `if (command !== 'serve' || isPreview) return {};` 保护，不影响根目录 `pnpm build` 与 `pnpm preview`。
- [ ] 核对浏览器 Network 实际 Request URL 的 `origin` 与路径，确认无 Axios 双前缀拼接、无 qiankun 宿主转发遗漏。
- [ ] 修改 `.env*` 或 `packages/vite.config.ts` 后已重启 `pnpm dev` 并复核类型检查与根目录 `pnpm build`。

## 失败兜底策略

- **代理请求落入错误后端**：先在浏览器 Network 检查实际 Request URL 是否出现 `/api/myApp/api/v1/...` 双前缀；若路径正确仍走错后端，检查 `VITE_API_BASE_URL` 是否为宽父前缀 `/api` 导致按顺序抢先截走。
- **qiankun 宿主内打开接口 404**：检查 Request URL 的 `origin`——嵌入宿主时相对路径请求发往宿主端口而非子应用端口，需在宿主开发代理或测试网关补齐对应前缀转发。
- **返回 200 但响应体是 HTML**：请求未命中任何 proxy 规则（常见于正则边界、拼写差异或未重启 `pnpm dev`），被 SPA 回退返回了 `index.html`。
- **生产部署后 404**：`packages/dist/` 不包含 Vite 代理，需在生产网关/Nginx 补齐对应前缀的转发与路径重写规则。
- **修改 `.env*` 无变化**：检查文件是否在 `packages/` 下、是否被 `.env.development.local` 或工厂显式选项覆盖，并确认已重启开发服务器。
