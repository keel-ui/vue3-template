# 代理合并语义、路径重写与客户端链路边界

## 1. 规则顺序与默认 `/api` 抢占

Vite 代理按 `Object.keys(server.proxy)` 声明顺序匹配第一条命中的规则，不保证最长前缀优先：

- 普通字符串 key 按 `startsWith` 匹配，例如 `'/api/v1'` 会误命中 `/api/v10/orders`。
- `defineKeelViteConfig` 先生成默认 `[apiBase]`，再用 Vite `mergeConfig` 合并 `overrides.server.proxy`，因此默认 key 永远排在最前。
- 若 `VITE_API_BASE_URL` 缺省（兜底 `'/api'`）或为 `'/api'`，即使 `overrides` 新增 `'^/api/v1(?:/|[?]|$)'`，请求 `/api/v1/orders` 仍会被前面的 `'/api'` 截走。

应对方案与权衡：

1. **统一网关按路径分流（首选）**：多个 `/api/*` 前缀本就由同一网关路由时，不拆分多条 `overrides.server.proxy`。**注意**：当默认 `VITE_API_BASE_URL` 为独立子前缀（如 `/api/dataSource` 或 `/api/myApp`）时，**仅修改 `VITE_PROXY_TARGET` 不会让 `/api/v1`、`/api/v2` 自动命中网关**；应保持 `packages/.env.*` 中的 `VITE_API_BASE_URL` 不变（保留 Axios `baseURL` 边界），在 `defineKeelViteConfig` 中通过现有 `apiBase: '^/api(?:/|[?]|$)'` 选项独立控制开发代理匹配范围（既统一转发 `/api/myApp/*`、`/api/v1/*`、`/api/v2/*`，又防止普通字符串 `'/api'` 误匹配 `/api2/*`、`/api-other/*`）。跨前缀接口在客户端仍需核对 `options.baseURL`，防止被 Axios 拼成 `/api/myApp/api/v1/...`。
2. **默认前缀使用独立子前缀（推荐，如 `/api/myApp`）**：前提是与后端网关契约一致，不得擅自单方面修改线上业务 `baseURL`。
3. **仅用 `apiBase` 选项收窄开发代理 key**：在 `defineKeelViteConfig({ apiBase: '/api/myApp', ... })` 仅改变 Vite 代理默认 key 而不改 `VITE_API_BASE_URL`。必须逐一确认原 `/api` 下其他请求的转发规则并显式补齐；若无法穷举，改用统一网关方案。

## 2. `overrides.server.proxy` 合并语义

`mergeConfig(baseConfig, overrideConfig)` 规则：

- **新增不同 key**：追加在默认 `[apiBase]` 之后，不自动继承默认规则的 `changeOrigin: true`、`cookieDomainRewrite: 'localhost'`、`cookiePathRewrite: '/'`。
- **同名 key 传对象**：逐字段合并，未传入的默认字段保持不变。
- **同名 key 传字符串**：替换为该字符串目标，不再保留默认对象中的 Cookie 重写字段。
- **传空对象 `{ server: { proxy: {} } }`**：不会清空默认代理；不存在 `proxy: false` 或 `proxies` 选项。

## 3. 客户端完整请求链路

`Orval 生成方法 url` → `Axios baseURL`（`mutator.ts` 默认读取 `VITE_API_BASE_URL || '/api'`）→ 浏览器 Network `Request URL` → Vite `server.proxy` → 真实后端。

以 `VITE_API_BASE_URL=/api/myApp` 为例：

| Orval `url` | 传入 `options` | 实际请求路径 | 说明 |
| --- | --- | --- | --- |
| `'/users'` | 无 | `/api/myApp/users` | 默认服务 |
| `'/api/v1/orders'` | 无 | `/api/myApp/api/v1/orders` | 前缀重复，落入默认服务 |
| `'/api/v1/orders'` | `{ baseURL: '' }` | `/api/v1/orders` | 命中 v1 代理 |
| `'/orders'` | `{ baseURL: '/api/v1' }` | `/api/v1/orders` | 命中 v1 代理 |

如果项目 Orval 未生成可透传 `baseURL` 的 `options` 参数，应记录该契约限制，优先修复 Orval 配置或通过网关统一路由；禁止手改 `packages/src/api/generated/`、禁止绕过 `mutator.ts`。

## 4. 路径重写（`rewrite`）验证要点

Vite 使用 `rewrite`（不是 `pathRewrite`）：

```ts
'^/api/v1(?:/|[?]|$)': {
  target: 'http://127.0.0.1:9001',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/v1(?=\/|[?]|$)/, '') || '/',
}
```

检查四类边界输入：

- `/api/v1/orders?id=1` → `/orders?id=1`
- `/api/v1` → `/`
- `/api/v1?x=1` → `/?x=1`
- `/api/v10/orders` → 不命中，保持原样

## 5. Cookie、WebSocket 与 HTTPS

- `changeOrigin: true` 只改转发请求头 `Host`，不保证登录态生效。
- Cookie 依赖 `Domain`、`Path`、`Secure`、`SameSite` 与同名冲突规则；默认 `cookieDomainRewrite: 'localhost'` 在 `127.0.0.1` 或局域网 IP 访问时不生效。
- 新加的多路 proxy 不会继承 Cookie 重写配置，使用 Cookie 会话时需显式补齐。
- WebSocket 代理需配置 `ws: true` 并确认网关放行 `Upgrade` / `Connection: upgrade`。
- HTTPS 后端优先信任本机开发证书，禁止全局关闭 TLS 校验。
