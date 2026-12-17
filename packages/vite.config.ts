import { defineKeelViteConfig } from '@keel-ui/vite-config';

/** 继承 Keel 公共微应用 Vite 8 构建配置；项目差异化代理、插件或构建覆盖可通过 overrides 注入。 */
export default defineKeelViteConfig({
  root: import.meta.dirname,
  port: 8081,
  optimizeDepsExclude: ['@/api/generated/quality'],
});
