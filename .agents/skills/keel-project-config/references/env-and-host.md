# 环境变量、qiankun 宿主联调与排障手册

## 1. `mode` 与 `packages/.env*` 加载规则

`defineKeelViteConfig({ root: import.meta.dirname })` 使用 `loadEnv(mode, appRoot)` 从 **`packages/`**（而非仓库根目录）读取 `VITE_*` 环境变量：

| 命令（微应用根目录） | `command` | `mode` | `isPreview` | 读取的主要 env 文件 |
| --- | --- | --- | --- | --- |
| `pnpm dev` | `'serve'` | `'development'` | `false` / `undefined` | `.env`、`.env.local`、`.env.development`、`.env.development.local` |
| `pnpm build` | `'build'` | `'production'` | `false` / `undefined` | `.env`、`.env.local`、`.env.production`、`.env.production.local` |
| `pnpm build:standalone` | `'build'` | `'production.standalone'` | `false` / `undefined` | `.env`、`.env.local`、`.env.production.standalone`、`.env.production.standalone.local` |
| `pnpm preview` | `'serve'` | `'production'` | `true` | `.env`、`.env.local`、`.env.production`、`.env.production.local` |

优先级从高到低：**工厂显式选项 > `.env.[mode].local` > `.env.[mode]` > `.env.local` > `.env` > 工厂内置兜底值**。

- 工厂内置兜底：`apiBase = '/api'`、`proxyTarget = 'http://localhost:3000'`、`browserTarget = 'chrome90'`、`standalone = false`。
- 脚手架新建项目通常生成 `VITE_API_BASE_URL=/api/<app>`、`VITE_PROXY_TARGET=http://127.0.0.1:3000`。
- 共用测试环境的多路代理目标可直接写在 `packages/vite.config.ts` 的 `overrides.server.proxy` 中，无需新建 `.env.development.local`；仅多人各自覆盖不同后端地址时，再写入 `packages/.env.development.local`（不入库）。改动 `.env*` 后必须重启 `pnpm dev`。
- 额外变量（如 `VITE_PROXY_V1_TARGET`）由业务在 `overrides` 中显式读取（推荐配合默认回退地址，如 `env.VITE_PROXY_V1_TARGET?.trim() || 'http://127.0.0.1:9001'`），工厂不会自动发现。

## 2. qiankun 宿主联调与部署产物边界

- **以浏览器 Network 的 Request URL `origin` 判定请求归属**：
  - 独立访问子应用（如 `http://localhost:8081/subApp/<app>/`）：请求发往子应用端口，经过子应用 Vite `server.proxy`。
  - 嵌入 qiankun 宿主访问（如 `http://localhost:8000/subApp/<app>/`）：相对路径请求发往**宿主 origin**，走宿主开发代理或测试网关，不经过子应用 Vite `server.proxy`。
- **部署产物统一入口**：微应用根目录执行 `pnpm build`（实际运行 `vite build && keel-vite postbuild dist --max-bytes=4000000`），产物输出至 `packages/dist/`。静态 `dist` 不包含可运行的 Vite 代理；生产路径转发、rewrite、TLS 与回退由网关或 Nginx 承担。
- `vite preview` 可能继承 `server.proxy`，仅作误判提示，不作为部署或联调验收替代。

## 3. 高频故障排查矩阵

按顺序核对：① Request URL（`origin` + 路径）→ ② 实际命中规则 → ③ 上游收到的路径与查询串 → ④ 状态码与 Cookie/响应头。

| 现象 | 可观察证据 | 修复范围 |
| --- | --- | --- |
| **404** | 双前缀 `/api/myApp/api/v1/...`、请求打到默认后端、后端收到多余前缀或宿主未转发 | 客户端 `options.baseURL` / Vite 代理顺序与 `rewrite` / 宿主代理 |
| **502 / ECONNREFUSED** | Vite 终端报 proxy error，上游无访问日志 | 核对 `overrides.server.proxy` 或 `.env.development.local` 目标端口并启动对应后端 |
| **401** | 已到达目标后端但缺 Cookie / Authorization，或 `Set-Cookie` 被浏览器忽略 | 补齐新 proxy 的 Cookie 重写、统一使用 `localhost` 访问、核对 `authMode` |
| **200 返回 HTML** | 响应 `Content-Type: text/html`，为 SPA `index.html` | 请求未命中任何 proxy 规则，核对前缀拼写与正则边界 |
| **改 `.env` 不生效** | 代理仍指向旧地址或旧前缀 | 确认文件在 `packages/` 下、检查 `.local` 与显式选项优先级、重启 `pnpm dev` |
| **开发正常部署失败** | 生产 `/api/v1/...` 报 404 或跨域 | 在生产网关 / Nginx 补齐多服务转发与 rewrite 配置 |
