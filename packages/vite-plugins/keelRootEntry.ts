import { mergeConfig, type Plugin, type UserConfig } from 'vite';

/**
 * 生产直接消费公开根入口；开发复用已有预构建，避免根 barrel 的全部导出进入浏览器。
 * @param getDevelopmentConfig 旧版开发隔离配置工厂，仅在 serve 时执行
 */
export const createKeelRootEntryPlugin = (getDevelopmentConfig?: () => UserConfig): Plugin => ({
  name: 'keel-public-root-entry',
  config(_config, { command }) {
    const development = command === 'serve' ? getDevelopmentConfig?.() : undefined;
    return mergeConfig(development ?? {}, {
      resolve: {
        alias: [
          {
            find: /^virtual:keel-heavy-components$/,
            replacement: development ? 'keel-heavy-runtime' : '@keel-ui/components',
          },
          { find: /^virtual:keel-light-components$/, replacement: '@keel-ui/components' },
        ],
      },
      optimizeDeps: { include: ['@keel-ui/components', '@keel-ui/components/locale'] },
    });
  },
});
