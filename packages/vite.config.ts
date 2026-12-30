import { defineKeelViteConfig } from '@keel-ui/vite-config';

/**
 * Keel 微应用公共 Vite 配置。
 *
 * 默认代理：VITE_API_BASE_URL → VITE_PROXY_TARGET（均在 packages/.env.* 配置）。
 * 多路代理：通过 overrides.server.proxy 直接扩展目标地址（仅 serve 生效；如需按开发者覆盖再读取 env）。
 *
 * 完整示例、环境变量优先级、客户端前缀拼接与排障见 README.md「工程配置与本地联调」。
 */
export default defineKeelViteConfig({
  root: import.meta.dirname,
  port: 8081,
  mock: false,
  optimizeDepsExclude: ['@/api/generated/quality'],

  // 多服务联调示例（仅本地开发生效，避免影响 pnpm build）：
  // 1. 默认 VITE_API_BASE_URL 不能为宽父前缀 /api（否则会按顺序提前截走子前缀）；
  // 2. 正则精确边界可防止 '/api/v1' 误命中 '/api/v10'；
  // 3. 如需按开发者切换地址，可改写为 target: env.VITE_PROXY_V1_TARGET?.trim() || 'http://127.0.0.1:9001'。
  // overrides: ({ command, isPreview }) => {
  //   if (command !== 'serve' || isPreview) return {};
  //   return {
  //     server: {
  //       proxy: {
  //         '^/api/v1(?:/|[?]|$)': {
  //           target: 'http://127.0.0.1:9001',
  //           changeOrigin: true,
  //           // 后端无前缀时启用 rewrite：
  //           // rewrite: (path: string) => path.replace(/^\/api\/v1(?=\/|[?]|$)/, '') || '/',
  //         },
  //         '^/api/v2(?:/|[?]|$)': {
  //           target: 'http://127.0.0.1:9002',
  //           changeOrigin: true,
  //         },
  //       },
  //     },
  //   };
  // },
});
