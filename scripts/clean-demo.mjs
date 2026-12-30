#!/usr/bin/env node
/**
 * 一键清理模板示例（Demo 视图、示例词条与默认 QualityRule 示例契约），平滑切入正式业务开发。
 * 可重复执行（幂等），且会保护用户已经替换为真实业务的 openapi/openapi.json。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

const HOME_VIEW_TEMPLATE = `<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { KCard } from '@keel-ui/components';

defineOptions({ name: 'HomePage' });

const { t } = useI18n();
</script>

<template>
  <div class="home-page">
    <KCard :title="t('home.welcomeTitle')" class="home-card">
      <p class="home-desc">{{ t('home.welcomeDesc') }}</p>
    </KCard>
  </div>
</template>

<style scoped lang="less">
.home-page {
  padding: 16px;
}

.home-card {
  width: 100%;
}

.home-desc {
  margin: 0;
  color: var(--keel-color-text-secondary);
}
</style>
`;

const CLEAN_ROUTER_TEMPLATE = `import type { RouteRecordRaw } from 'vue-router';
import { HomeOutlined } from '@antdv-next/icons';
import { MENU_TYPE } from './utils';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    redirect: '/home',
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/Login/index.vue'),
    meta: { menuType: MENU_TYPE.INNER_MENU, title: '登录', keepAlive: false, hidden: true },
  },
  {
    path: '/home',
    name: 'HomePage',
    component: () => import('@/views/Home/index.vue'),
    meta: {
      title: '首页',
      i18nKey: 'route.home',
      icon: HomeOutlined,
      keepAlive: true,
    },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'Exception404',
    component: () => import('@/views/Exception404/index.vue'),
    meta: {
      title: '页面不存在',
      hidden: true,
      menuType: MENU_TYPE.INNER_MENU,
    },
  },
];

export { routes, MENU_TYPE };
export default routes;
`;

const HOME_I18N_MAP = {
  'zh-CN': {
    routeLine: "    home: '首页',",
    homeBlock: `  home: {
    welcomeTitle: '欢迎使用微应用',
    welcomeDesc: '示例页面已清理，现在可以直接在 packages/src/views/ 下开发业务模块。',
  },`,
  },
  'zh-TW': {
    routeLine: "    home: '首頁',",
    homeBlock: `  home: {
    welcomeTitle: '歡迎使用微應用',
    welcomeDesc: '範例頁面已清理，現在可以直接在 packages/src/views/ 下開發業務模組。',
  },`,
  },
  'en-US': {
    routeLine: "    home: 'Home',",
    homeBlock: `  home: {
    welcomeTitle: 'Welcome',
    welcomeDesc: 'Demo files have been removed. You can now build your business modules under packages/src/views/.',
  },`,
  },
};

export async function cleanDemo(projectRoot = repoRoot) {
  const pkgRoot = path.join(projectRoot, 'packages');
  const srcRoot = path.join(pkgRoot, 'src');

  // 1. 删除示例视图与示例多语言模块
  await fs.rm(path.join(srcRoot, 'views/Demo'), { recursive: true, force: true });
  for (const locale of ['zh-CN', 'zh-TW', 'en-US']) {
    await fs.rm(path.join(srcRoot, 'locales/lang', locale, 'demo.ts'), { force: true });
  }

  // 2. 创建干净首页占位视图
  const homeViewDir = path.join(srcRoot, 'views/Home');
  await fs.mkdir(homeViewDir, { recursive: true });
  const homeViewPath = path.join(homeViewDir, 'index.vue');
  if (!(await pathExists(homeViewPath))) {
    await fs.writeFile(homeViewPath, HOME_VIEW_TEMPLATE, 'utf8');
  }

  // 3. 更新路由（仅在仍引用 views/Demo 时切换为干净路由，保护已编写的业务路由）
  const routerPath = path.join(srcRoot, 'router/index.ts');
  if (await pathExists(routerPath)) {
    const routerContent = await fs.readFile(routerPath, 'utf8');
    if (routerContent.includes('@/views/Demo/index.vue')) {
      await fs.writeFile(routerPath, CLEAN_ROUTER_TEMPLATE, 'utf8');
    }
  }

  // 4. 更新三语 common.ts（保持三语键严格对称）
  for (const locale of ['zh-CN', 'zh-TW', 'en-US']) {
    const commonPath = path.join(srcRoot, 'locales/lang', locale, 'common.ts');
    if (!(await pathExists(commonPath))) continue;
    let content = await fs.readFile(commonPath, 'utf8');
    const localePatch = HOME_I18N_MAP[locale];
    if (/^\s*demoTable:.*$/m.test(content)) {
      content = content.replace(/^\s*demoTable:.*$/m, localePatch.routeLine);
    } else if (!/^\s*home:/m.test(content)) {
      content = content.replace(/(route:\s*\{\n)/, `$1${localePatch.routeLine}\n`);
    }
    if (!/^\s*home:\s*\{/m.test(content)) {
      content = content.replace(/(route:\s*\{[\s\S]*?\},)/, `$1\n${localePatch.homeBlock}`);
    }
    await fs.writeFile(commonPath, content, 'utf8');
  }

  // 5. 若 openapi/openapi.json 仍为模板自带的 QualityRule 示例契约，一并清理示例生成代码
  const openapiPath = path.join(projectRoot, 'openapi/openapi.json');
  if (await pathExists(openapiPath)) {
    const openapiText = await fs.readFile(openapiPath, 'utf8');
    if (openapiText.includes('QualityRuleController')) {
      const appPkgPath = path.join(pkgRoot, 'package.json');
      let appTitle = 'MicroApp';
      if (await pathExists(appPkgPath)) {
        try {
          appTitle = JSON.parse(await fs.readFile(appPkgPath, 'utf8')).name || appTitle;
        } catch {}
      }
      await fs.writeFile(
        openapiPath,
        `${JSON.stringify(
          {
            openapi: '3.1.0',
            info: { title: `${appTitle} API`, version: '1.0.0' },
            paths: {},
          },
          null,
          2
        )}\n`,
        'utf8'
      );

      await fs.rm(path.join(srcRoot, 'api/generated/quality'), { recursive: true, force: true });

      const apiIndexPath = path.join(srcRoot, 'api/index.ts');
      if (await pathExists(apiIndexPath)) {
        const apiIndexContent = await fs.readFile(apiIndexPath, 'utf8');
        if (apiIndexContent.includes('./generated/quality')) {
          await fs.writeFile(
            apiIndexPath,
            `/**
 * API 统一导出文件
 * 替换 openapi/openapi.json 并运行 pnpm generate:api 后，在此导出对应业务模块客户端。
 */

export {};
`,
            'utf8'
          );
        }
      }

      const viteConfigPath = path.join(pkgRoot, 'vite.config.ts');
      if (await pathExists(viteConfigPath)) {
        const viteContent = await fs.readFile(viteConfigPath, 'utf8');
        const nextVite = viteContent.replace(/\s*optimizeDepsExclude:\s*\['@\/api\/generated\/quality'\],?\n/, '\n');
        if (nextVite !== viteContent) {
          await fs.writeFile(viteConfigPath, nextVite, 'utf8');
        }
      }
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  cleanDemo()
    .then(() => {
      console.log('✅ 已清理 Demo 示例视图、示例多语言与示例契约，保留干净的首页骨架。');
      console.log('   可运行 pnpm check:i18n && pnpm verify && pnpm build 验证当前工程。');
    })
    .catch(error => {
      console.error('❌ 清理示例失败:', error);
      process.exitCode = 1;
    });
}
