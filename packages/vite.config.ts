import { defineKeelViteConfig } from '@keel-ui/vite-config';

/**
 * Keel 微应用公共 Vite 配置。
 *
 * 默认代理：VITE_API_BASE_URL → VITE_PROXY_TARGET（均在 packages/.env.* 配置）。
 * 多路代理：通过 overrides.server.proxy 扩展，并在 packages/.env.development.local 补充额外目标变量。
 *
 * 完整示例、环境变量优先级、客户端前缀拼接与排障见 README.md「工程配置与本地联调」。
 */
export default defineKeelViteConfig({
  root: import.meta.dirname,
  port: 8081,
  optimizeDepsExclude: ['@/api/generated/quality'],

  // 多服务联调示例（Keel 不会自动发现额外变量；仅本地开发生效，避免影响 pnpm build）：
  // 注意：
  // 1. 默认 VITE_API_BASE_URL 不能抢先匹配新增前缀（如 /api 会按顺序截走 /api/v1、/api/v2）；
  // 2. 普通字符串前缀按 startsWith 匹配，'/api/v1' 会误命中 /api/v10，建议使用正则精确边界。
  // overrides: ({ command, isPreview, env }) => {
  //   if (command !== 'serve' || isPreview) return {};
  //   const v1 = env.VITE_PROXY_V1_TARGET?.trim();
  //   const v2 = env.VITE_PROXY_V2_TARGET?.trim();
  //   if (!v1 || !v2) {
  //     throw new Error('多服务联调需要配置 VITE_PROXY_V1_TARGET 和 VITE_PROXY_V2_TARGET');
  //   }
  //   return {
  //     server: {
  //       proxy: {
  //         '^/api/v1(?:/|[?]|$)': { target: v1, changeOrigin: true },
  //         '^/api/v2(?:/|[?]|$)': { target: v2, changeOrigin: true },
  //       },
  //     },
  //   };
  // },
});
